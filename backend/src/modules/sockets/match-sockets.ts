import type { Server as HttpServer } from "node:http";
import { Server as SocketServer, type Socket } from "socket.io";
import { prisma } from "../../config/database.js";
import { matchesService } from "../matches/matches.service.js";
import {
  subscribeToPersistedBalls,
  type BallEvent,
} from "../simulator/simulation.events.js";
import { subscribeToLeaderboardUpdates } from "../leaderboard/leaderboard.events.js";
import { subscribeToChatMessages } from "../chat/chat.events.js";
import { subscribeToBallCommentary } from "../ai/commentary.events.js";

type ReplayConnectionState = {
  mode: "REPLAY";
  matchId: string;
  lastSeq: number;
  buffer: Map<number, BallEvent>;
  pending: Map<number, BallEvent>;
};

type LiveConnectionState = {
  mode: "LIVE";
  matchId: string;
  lastSeq: number;
  buffer: Map<number, BallEvent>;
  pending: Map<number, BallEvent>;
};

type ConnectionState = ReplayConnectionState | LiveConnectionState;

export type SocketReplayProvider = (
  matchId: string,
  since: number,
) => Promise<BallEvent["ball"][]>;

export type SocketMatchProvider = (matchId: string) => Promise<{ id: string } | null>;

export type MatchSocketServer = {
  io: SocketServer;
  close(): Promise<void>;
};

function toEvent(matchId: string, ball: BallEvent["ball"]): BallEvent {
  return { type: "ball", seq: ball.seq, matchId, ball };
}

function parseConnectionQuery(socket: Socket): {
  matchId: string;
  since: number;
} {
  const matchIdValue = socket.handshake.query.matchId;
  const sinceValue = socket.handshake.query.since;
  const matchId = Array.isArray(matchIdValue)
    ? matchIdValue[0]
    : matchIdValue;
  if (typeof matchId !== "string" || matchId.trim().length === 0) {
    throw new Error("matchId must be a non-empty string");
  }
  if (sinceValue !== undefined) {
    const values = Array.isArray(sinceValue) ? sinceValue : [sinceValue];
    if (values.length !== 1) {
      throw new Error("since must be a non-negative integer");
    }
  }
  const rawSince =
    sinceValue === undefined
      ? "0"
      : Array.isArray(sinceValue)
        ? sinceValue[0]
        : sinceValue;
  if (typeof rawSince !== "string" || !/^\d+$/.test(rawSince)) {
    throw new Error("since must be a non-negative integer");
  }
  const since = Number(rawSince);
  if (!Number.isSafeInteger(since) || since < 0) {
    throw new Error("since must be a non-negative integer");
  }
  return { matchId: matchId.trim(), since };
}

function deliverOrdered(socket: Socket, event: BallEvent): void {
  const state = socket.data.connection as ConnectionState | undefined;
  if (!state || event.matchId !== state.matchId) {
    return;
  }
  if (event.seq <= state.lastSeq) {
    return;
  }
  if (event.seq === state.lastSeq + 1) {
    socket.emit("ball", event);
    state.lastSeq = event.seq;
    let next = state.pending.get(state.lastSeq + 1);
    while (next) {
      state.pending.delete(next.seq);
      socket.emit("ball", next);
      state.lastSeq = next.seq;
      next = state.pending.get(state.lastSeq + 1);
    }
    return;
  }
  state.pending.set(event.seq, event);
}

export function createMatchSocketServer(
  httpServer: HttpServer,
  replayProvider: SocketReplayProvider = async (matchId, since) => {
    const balls = await matchesService.getMatchBalls(matchId, since);
    return balls.map((ball) => ({
      ...ball,
      createdAt: ball.createdAt.toISOString(),
    }));
  },
  matchProvider: SocketMatchProvider = async (matchId) => {
    return prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
  },
): MatchSocketServer {
  const io = new SocketServer(httpServer, {
    cors: { origin: true, credentials: true },
  });
  const namespace = io.of("/ws");

  namespace.use(async (socket, next) => {
    try {
      const { matchId, since } = parseConnectionQuery(socket);
      const match = await matchProvider(matchId);
      if (!match) {
        next(new Error("Match not found"));
        return;
      }
      socket.data.requestedMatchId = matchId;
      socket.data.requestedSince = since;
      next();
    } catch (error: unknown) {
      next(error instanceof Error ? error : new Error("Invalid connection parameters"));
    }
  });

  namespace.on("connection", (socket) => {
    const matchId = socket.data.requestedMatchId as string;
    const since = socket.data.requestedSince as number;
    const state: ReplayConnectionState = {
      mode: "REPLAY",
      matchId,
      lastSeq: since,
      buffer: new Map(),
      pending: new Map(),
    };
    socket.data.connection = state;

    void socket.join(`match:${matchId}`);
    void (async () => {
      let replay: BallEvent["ball"][];
      try {
        replay = await replayProvider(matchId, since);
      } catch (error: unknown) {
        socket.emit("error", {
          type: "replay_error",
          message: error instanceof Error ? error.message : "Replay failed",
        });
        socket.disconnect(true);
        return;
      }

      const merged = new Map<number, BallEvent>();
      for (const ball of replay) {
        merged.set(ball.seq, toEvent(matchId, ball));
      }
      for (const event of state.buffer.values()) {
        merged.set(event.seq, event);
      }
      state.buffer.clear();

      const ordered = [...merged.values()].sort((left, right) => left.seq - right.seq);
      for (const event of ordered) {
        deliverOrdered(socket, event);
      }

      const liveState: LiveConnectionState = {
        mode: "LIVE",
        matchId,
        lastSeq: state.lastSeq,
        buffer: new Map(),
        pending: state.pending,
      };
      socket.data.connection = liveState;
    })();

    socket.on("disconnect", () => {
      delete socket.data.connection;
    });
  });

  const unsubscribe = subscribeToPersistedBalls((event) => {
    for (const socket of namespace.sockets.values()) {
      const state = socket.data.connection as ConnectionState | undefined;
      if (!state || state.matchId !== event.matchId) {
        continue;
      }
      if (state.mode === "REPLAY") {
        state.buffer.set(event.seq, event);
      } else {
        deliverOrdered(socket, event);
      }
    }
  });
  const unsubscribeLeaderboard = subscribeToLeaderboardUpdates((update) => {
    namespace
      .to(`match:${update.matchId}`)
      .emit("leaderboard:update", update);
  });
  const unsubscribeChat = subscribeToChatMessages((message) => {
    namespace
      .to(`match:${message.matchId}`)
      .emit("chat:message", message);
  });
  const unsubscribeCommentary = subscribeToBallCommentary((event) => {
    namespace
      .to(`match:${event.matchId}`)
      .emit("ball:commentary", event);
  });

  return {
    io,
    async close() {
      unsubscribe();
      unsubscribeLeaderboard();
      unsubscribeChat();
      unsubscribeCommentary();
      await io.close();
    },
  };
}
