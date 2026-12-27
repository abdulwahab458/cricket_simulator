import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { getSocketNamespaceUrl } from "../lib/api-client";
import type {
  BallEvent,
  ChatMessage,
  LeaderboardResponse,
} from "../types/api";

export type ConnectionStatus = "connecting" | "live" | "reconnecting" | "disconnected";

type MatchSocketHandlers = {
  onBall(event: BallEvent): void;
  onCommentary(event: { matchId: string; seq: number; commentary: string }): void;
  onLeaderboard(event: LeaderboardResponse): void;
  onChatMessage(event: ChatMessage): void;
  onReconnect?(): void;
};

export function useMatchSocket(
  matchId: string | undefined,
  initialSequence: number,
  enabled: boolean,
  handlers: MatchSocketHandlers,
): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const handlersRef = useRef(handlers);
  const sequenceRef = useRef(initialSequence);
  const matchIdRef = useRef(matchId);

  handlersRef.current = handlers;
  if (matchIdRef.current !== matchId) {
    matchIdRef.current = matchId;
    sequenceRef.current = initialSequence;
  }
  if (initialSequence > sequenceRef.current) {
    sequenceRef.current = initialSequence;
  }

  useEffect(() => {
    if (!matchId || !enabled) {
      setStatus("disconnected");
      return;
    }

    let wasConnected = false;
    let lastSeq = sequenceRef.current;
    const pendingBalls = new Map<number, BallEvent>();
    const socket: Socket = io(getSocketNamespaceUrl(), {
      query: { matchId, since: String(lastSeq) },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5_000,
      timeout: 8_000,
    });

    socket.on("connect", () => {
      const reconnected = wasConnected;
      wasConnected = true;
      setStatus("live");
      if (reconnected) handlersRef.current.onReconnect?.();
      socket.io.opts.query = { matchId, since: String(sequenceRef.current) };
    });
    socket.on("disconnect", () => setStatus("reconnecting"));
    socket.io.on("reconnect_attempt", () => {
      setStatus("reconnecting");
      socket.io.opts.query = { matchId, since: String(sequenceRef.current) };
    });
    socket.on("connect_error", () => setStatus("reconnecting"));
    socket.on("ball", (event: BallEvent) => {
      if (event.matchId !== matchId || event.seq <= lastSeq) return;
      pendingBalls.set(event.seq, event);
      let next = pendingBalls.get(lastSeq + 1);
      while (next) {
        pendingBalls.delete(next.seq);
        lastSeq = next.seq;
        sequenceRef.current = lastSeq;
        handlersRef.current.onBall(next);
        next = pendingBalls.get(lastSeq + 1);
      }
    });
    socket.on(
      "ball:commentary",
      (event: { matchId: string; seq: number; commentary: string }) => {
        if (event.matchId === matchId) handlersRef.current.onCommentary(event);
      },
    );
    socket.on("leaderboard:update", (event: LeaderboardResponse) => {
      if (event.matchId === matchId) handlersRef.current.onLeaderboard(event);
    });
    socket.on("chat:message", (event: ChatMessage) => {
      if (event.matchId === matchId) handlersRef.current.onChatMessage(event);
    });

    return () => {
      socket.removeAllListeners();
      socket.io.removeAllListeners();
      socket.disconnect();
      pendingBalls.clear();
    };
  }, [matchId, enabled]);

  return status;
}
