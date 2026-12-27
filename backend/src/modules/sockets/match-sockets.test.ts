import assert from "node:assert/strict";
import { createServer, type Server as HttpServer } from "node:http";
import test, { type TestContext } from "node:test";
import { io as createClient, type Socket as ClientSocket } from "socket.io-client";
import { createMatchSocketServer, type MatchSocketServer } from "./match-sockets.js";
import { publishPersistedBall, type BallEvent } from "../simulator/simulation.events.js";
import {
  publishLeaderboardUpdate,
  type LeaderboardUpdate,
} from "../leaderboard/leaderboard.events.js";
import {
  publishChatMessage,
  type ChatMessageEvent,
} from "../chat/chat.events.js";
import {
  publishBallCommentary,
  type BallCommentaryEvent,
} from "../ai/commentary.events.js";

async function startSocketTest(
  context: TestContext,
  ballsByMatch: Map<string, BallEvent["ball"][]>,
  existingMatches: Set<string>,
): Promise<{ url: string; socketServer: MatchSocketServer; httpServer: HttpServer }> {
  const httpServer = createServer();
  const socketServer = createMatchSocketServer(
    httpServer,
    async (matchId, since) =>
      (ballsByMatch.get(matchId) ?? []).filter((ball) => ball.seq > since),
    async (matchId) => (existingMatches.has(matchId) ? { id: matchId } : null),
  );
  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(0, "127.0.0.1", resolve);
  });
  const address = httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("Test server did not bind");
  }
  context.after(async () => {
    await socketServer.close();
  });
  return { url: `http://127.0.0.1:${address.port}`, socketServer, httpServer };
}

function connect(url: string, matchId: string, since = 0): ClientSocket {
  return createClient(`${url}/ws`, {
    transports: ["websocket"],
    query: { matchId, since: String(since) },
    forceNew: true,
    reconnection: false,
  });
}

function ball(seq: number, matchId = "demo"): BallEvent {
  return {
    type: "ball",
    seq,
    matchId,
    ball: {
      inningsId: "innings-1",
      seq,
      overNumber: 1,
      ballNumber: seq,
      striker: { id: "a" },
      nonStriker: { id: "b" },
      bowler: { id: "c" },
      batterRuns: seq,
      extraRuns: 0,
      totalRuns: seq,
      extraType: null,
      isLegal: true,
      dismissalType: null,
      dismissedPlayer: null,
      createdAt: new Date().toISOString(),
    },
  };
}

function onceBall(socket: ClientSocket): Promise<BallEvent> {
  return new Promise((resolve, reject) => {
    socket.once("ball", resolve);
    socket.once("connect_error", reject);
  });
}

test("validates match and since parameters", async (context) => {
  const { url } = await startSocketTest(
    context,
    new Map([["demo", []]]),
    new Set(["demo"]),
  );

  const missing = createClient(`${url}/ws`, {
    transports: ["websocket"],
    query: {},
    forceNew: true,
    reconnection: false,
  });
  await assert.rejects(
    new Promise<void>((resolve, reject) => {
      missing.on("connect", resolve);
      missing.on("connect_error", reject);
    }),
  );
  missing.disconnect();

  for (const since of ["-1", "1.5", "abc"]) {
    const invalid = createClient(`${url}/ws`, {
      transports: ["websocket"],
      query: { matchId: "demo", since },
      forceNew: true,
      reconnection: false,
    });
    await assert.rejects(
      new Promise<void>((resolve, reject) => {
        invalid.on("connect", resolve);
        invalid.on("connect_error", reject);
      }),
    );
    invalid.disconnect();
  }

  const nonexistent = connect(url, "missing");
  await assert.rejects(
    new Promise<void>((resolve, reject) => {
      nonexistent.on("connect", resolve);
      nonexistent.on("connect_error", reject);
    }),
  );
  nonexistent.disconnect();
});

test("replays missed balls before buffered live deliveries and removes duplicates", async (context) => {
  const existing = new Set(["demo"]);
  const replay = Array.from({ length: 5 }, (_, index) => ball(index + 6).ball);
  const { url } = await startSocketTest(
    context,
    new Map([["demo", replay]]),
    existing,
  );
  const client = connect(url, "demo", 5);
  const received: BallEvent[] = [];
  client.on("ball", (event: BallEvent) => received.push(event));
  await new Promise<void>((resolve, reject) => {
    client.on("connect", resolve);
    client.on("connect_error", reject);
  });

  await new Promise((resolve) => setTimeout(resolve, 30));
  publishPersistedBall(ball(10));
  publishPersistedBall(ball(11));
  publishPersistedBall(ball(12));
  await new Promise((resolve) => setTimeout(resolve, 50));

  assert.deepEqual(received.map((event) => event.seq), [6, 7, 8, 9, 10, 11, 12]);
  assert.ok(received.every((event) => event.ball.inningsId === "innings-1"));
  client.disconnect();
});

test("50 clients receive the same live sequence without duplicates", async (context) => {
  const { url } = await startSocketTest(
    context,
    new Map([["demo", []]]),
    new Set(["demo"]),
  );
  const clients = Array.from({ length: 50 }, () => connect(url, "demo", 0));
  await Promise.all(clients.map((client) =>
    new Promise<void>((resolve, reject) => {
      client.on("connect", resolve);
      client.on("connect_error", reject);
    }),
  ));
  await new Promise((resolve) => setTimeout(resolve, 20));

  const received = clients.map(() => [] as number[]);
  clients.forEach((client, index) => {
    client.on("ball", (event: BallEvent) => received[index]?.push(event.seq));
  });
  for (let seq = 1; seq <= 10; seq += 1) {
    publishPersistedBall(ball(seq));
  }
  await new Promise((resolve) => setTimeout(resolve, 100));

  assert.ok(received.every((seqs) => seqs.join(",") === "1,2,3,4,5,6,7,8,9,10"));
  clients.forEach((client) => client.disconnect());
});

test("match rooms isolate live deliveries", async (context) => {
  const { url } = await startSocketTest(
    context,
    new Map([["demo", []], ["other", []]]),
    new Set(["demo", "other"]),
  );
  const demo = connect(url, "demo");
  const other = connect(url, "other");
  await Promise.all([onceBall(demo), onceBall(other)].map(async (promise) => {
    void promise;
  }));
  await new Promise((resolve) => setTimeout(resolve, 20));

  let demoSeq: number | undefined;
  let otherSeq: number | undefined;
  demo.on("ball", (event: BallEvent) => { demoSeq = event.seq; });
  other.on("ball", (event: BallEvent) => { otherSeq = event.seq; });
  publishPersistedBall(ball(1, "demo"));
  await new Promise((resolve) => setTimeout(resolve, 30));

  assert.equal(demoSeq, 1);
  assert.equal(otherSeq, undefined);
  demo.disconnect();
  other.disconnect();
});

test("leaderboard updates are broadcast only to the subscribed match room", async (context) => {
  const { url } = await startSocketTest(
    context,
    new Map([["demo", []], ["other", []]]),
    new Set(["demo", "other"]),
  );
  const demo = connect(url, "demo");
  const other = connect(url, "other");
  await Promise.all(
    [demo, other].map(
      (client) =>
        new Promise<void>((resolve, reject) => {
          client.once("connect", resolve);
          client.once("connect_error", reject);
        }),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 30));

  const demoUpdate = new Promise<LeaderboardUpdate>((resolve) => {
    demo.once("leaderboard:update", resolve);
  });
  let otherReceivedUpdate = false;
  other.on("leaderboard:update", () => {
    otherReceivedUpdate = true;
  });
  const update: LeaderboardUpdate = {
    matchId: "demo",
    leaderboard: [{ userId: "fan-1", name: "Fan One", points: 10 }],
  };
  publishLeaderboardUpdate(update);
  assert.deepEqual(await demoUpdate, update);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(otherReceivedUpdate, false);
  demo.disconnect();
  other.disconnect();
});

test("approved chat messages are broadcast only to the subscribed match room", async (context) => {
  const { url } = await startSocketTest(
    context,
    new Map([["demo", []], ["other", []]]),
    new Set(["demo", "other"]),
  );
  const demo = connect(url, "demo");
  const other = connect(url, "other");
  await Promise.all(
    [demo, other].map(
      (client) =>
        new Promise<void>((resolve, reject) => {
          client.once("connect", resolve);
          client.once("connect_error", reject);
        }),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 30));

  const demoMessage = new Promise<ChatMessageEvent>((resolve) => {
    demo.once("chat:message", resolve);
  });
  let otherReceivedMessage = false;
  other.on("chat:message", () => {
    otherReceivedMessage = true;
  });
  const message: ChatMessageEvent = {
    id: "message-1",
    matchId: "demo",
    userId: "fan-1",
    senderName: "Fan One",
    text: "Great shot!",
    createdAt: new Date().toISOString(),
    moderationStatus: "APPROVED",
  };
  publishChatMessage(message);
  assert.deepEqual(await demoMessage, message);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(otherReceivedMessage, false);
  demo.disconnect();
  other.disconnect();
});

test("persisted commentary is broadcast only to the subscribed match room", async (context) => {
  const { url } = await startSocketTest(
    context,
    new Map([["demo", []], ["other", []]]),
    new Set(["demo", "other"]),
  );
  const demo = connect(url, "demo");
  const other = connect(url, "other");
  await Promise.all(
    [demo, other].map(
      (client) =>
        new Promise<void>((resolve, reject) => {
          client.once("connect", resolve);
          client.once("connect_error", reject);
        }),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 30));

  const demoCommentary = new Promise<BallCommentaryEvent>((resolve) => {
    demo.once("ball:commentary", resolve);
  });
  let otherReceivedCommentary = false;
  other.on("ball:commentary", () => {
    otherReceivedCommentary = true;
  });
  const event: BallCommentaryEvent = {
    ballId: "ball-17",
    matchId: "demo",
    seq: 17,
    commentary: "A crisp boundary.",
  };
  publishBallCommentary(event);
  assert.deepEqual(await demoCommentary, event);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(otherReceivedCommentary, false);
  demo.disconnect();
  other.disconnect();
});
