import assert from "node:assert/strict";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import type { prisma } from "../../config/database.js";
import { createApp } from "../../app.js";
import { createToken } from "../auth/auth.helpers.js";
import { createChatRouter } from "./chat.routes.js";
import { ChatRateLimiter } from "./chat-rate-limiter.js";
import { createChatService } from "./chat.service.js";
import { ModerationUnavailableError } from "./chat-moderation.js";
import type { ChatMessageEvent } from "./chat.events.js";

type FakeMessage = {
  id: string;
  matchId: string;
  userId: string;
  text: string;
  createdAt: Date;
  moderationStatus: "APPROVED" | "BLOCKED" | "PENDING";
  moderationReason: string | null;
  user: { name: string };
};

function makeDatabase(options?: {
  matchExists?: boolean;
  persistenceFails?: boolean;
  history?: FakeMessage[];
}) {
  const createCalls: Array<Record<string, unknown>> = [];
  const historyCalls: Array<Record<string, unknown>> = [];
  const persisted: FakeMessage[] = [];
  let committed = false;
  let nextId = 1;
  const transaction = {
    chatMessage: {
      create: async (args: {
        data: Record<string, unknown>;
        select: Record<string, unknown>;
      }) => {
        createCalls.push(args);
        if (options?.persistenceFails) {
          throw new Error("database write failed");
        }
        const message: FakeMessage = {
          id: `message-${nextId++}`,
          matchId: String(args.data.matchId),
          userId: String(args.data.userId),
          text: String(args.data.text),
          createdAt: new Date("2026-12-27T00:00:00.000Z"),
          moderationStatus: args.data.moderationStatus as "APPROVED",
          moderationReason: args.data.moderationReason as null,
          user: { name: "Fan Name" },
        };
        persisted.push(message);
        return message;
      },
    },
  };
  const database = {
    match: {
      findUnique: async () =>
        options?.matchExists === false ? null : { id: "demo" },
    },
    $transaction: async <T>(
      callback: (client: typeof transaction) => Promise<T>,
    ) => {
      const result = await callback(transaction);
      committed = true;
      return result;
    },
    chatMessage: {
      findMany: async (args: Record<string, unknown>) => {
        historyCalls.push(args);
        const where = args.where as {
          moderationStatus: "APPROVED";
        };
        const skip = args.skip as number;
        const take = args.take as number;
        return (options?.history ?? [])
          .filter((message) => message.moderationStatus === where.moderationStatus)
          .sort(
            (left, right) =>
              left.createdAt.getTime() - right.createdAt.getTime() ||
              left.id.localeCompare(right.id),
          )
          .slice(skip, skip + take);
      },
    },
  } as unknown as typeof prisma;
  return {
    database,
    createCalls,
    historyCalls,
    persisted,
    isCommitted: () => committed,
  };
}

const fanToken = createToken({
  id: "fan-1",
  name: "Fan Name",
  email: "fan@example.test",
  role: "FAN",
});
const anotherFanToken = createToken({
  id: "fan-2",
  name: "Another Fan",
  email: "another@example.test",
  role: "FAN",
});
const adminToken = createToken({
  id: "admin-1",
  name: "Admin",
  email: "admin@example.test",
  role: "ADMIN",
});

function authorization(token: string): HeadersInit {
  return { authorization: `Bearer ${token}` };
}

async function startApi(
  context: TestContext,
  options?: {
    database?: typeof prisma;
    moderate?: (text: string) => Promise<{ approved: boolean; reason: string | null }>;
    rateLimiter?: ChatRateLimiter;
    publish?: (message: ChatMessageEvent) => void;
    now?: () => number;
  },
): Promise<string> {
  const service = createChatService(options);
  const app = createApp(undefined, undefined, undefined, createChatRouter(service));
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  context.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("The test API did not bind to a TCP port.");
  }
  return `http://127.0.0.1:${address.port}/api/matches`;
}

async function postChat(
  endpoint: string,
  token: string | undefined,
  text: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  return fetch(`${endpoint}/demo/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({ text }),
  });
}

test("FAN chat is trimmed, persisted as approved, then published after commit", async (context) => {
  const fake = makeDatabase();
  const broadcasts: ChatMessageEvent[] = [];
  const endpoint = await startApi(context, {
    database: fake.database,
    moderate: async () => ({ approved: true, reason: null }),
    publish: (message) => {
      assert.equal(fake.isCommitted(), true);
      broadcasts.push(message);
    },
  });
  const response = await postChat(endpoint, fanToken, "  Great shot!  ");
  const body = (await response.json()) as { message: ChatMessageEvent };

  assert.equal(response.status, 201);
  assert.equal(body.message.text, "Great shot!");
  assert.equal(body.message.userId, "fan-1");
  assert.equal(body.message.senderName, "Fan Name");
  assert.equal(body.message.moderationStatus, "APPROVED");
  assert.equal(fake.createCalls[0]?.data && (fake.createCalls[0].data as { userId: string }).userId, "fan-1");
  assert.equal((fake.createCalls[0]?.data as { moderationStatus: string }).moderationStatus, "APPROVED");
  assert.deepEqual(broadcasts, [body.message]);
});

test("chat submission requires FAN authentication and valid text", async (context) => {
  const fake = makeDatabase();
  const moderationCalls: string[] = [];
  const endpoint = await startApi(context, {
    database: fake.database,
    moderate: async (text) => {
      moderationCalls.push(text);
      return { approved: true, reason: null };
    },
  });

  assert.equal((await postChat(endpoint, undefined, "hello")).status, 401);
  assert.equal((await postChat(endpoint, adminToken, "hello")).status, 403);
  for (const text of ["", "   ", "x".repeat(501), 42, null]) {
    assert.equal((await postChat(endpoint, fanToken, text)).status, 400);
  }
  assert.equal(moderationCalls.length, 0);
  assert.equal(fake.createCalls.length, 0);
});

test("missing match returns 404 before moderation", async (context) => {
  const fake = makeDatabase({ matchExists: false });
  let moderationCalls = 0;
  const endpoint = await startApi(context, {
    database: fake.database,
    moderate: async () => {
      moderationCalls += 1;
      return { approved: true, reason: null };
    },
  });

  const response = await postChat(endpoint, fanToken, "hello");
  assert.equal(response.status, 404);
  assert.equal(moderationCalls, 0);
});

test("five messages are allowed in ten seconds; the sixth is rejected per user", async (context) => {
  const fake = makeDatabase();
  const limiter = new ChatRateLimiter();
  const endpoint = await startApi(context, {
    database: fake.database,
    rateLimiter: limiter,
    moderate: async () => ({ approved: true, reason: null }),
  });

  for (let index = 0; index < 5; index += 1) {
    assert.equal((await postChat(endpoint, fanToken, `message ${index}`)).status, 201);
  }
  assert.equal((await postChat(endpoint, fanToken, "sixth")).status, 429);
  assert.equal((await postChat(endpoint, anotherFanToken, "other user")).status, 201);
});

test("concurrent requests cannot bypass the user rate limit", async (context) => {
  const fake = makeDatabase();
  const limiter = new ChatRateLimiter();
  const endpoint = await startApi(context, {
    database: fake.database,
    rateLimiter: limiter,
    moderate: async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { approved: true, reason: null };
    },
  });

  const responses = await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      postChat(endpoint, fanToken, `concurrent ${index}`),
    ),
  );
  assert.equal(responses.filter((response) => response.status === 201).length, 5);
  assert.equal(responses.filter((response) => response.status === 429).length, 3);
});

test("rejected moderation returns 422, is not persisted or broadcast, and releases its rate slot", async (context) => {
  const fake = makeDatabase();
  const limiter = new ChatRateLimiter();
  const broadcasts: ChatMessageEvent[] = [];
  let approvals = 0;
  const endpoint = await startApi(context, {
    database: fake.database,
    rateLimiter: limiter,
    moderate: async () => {
      approvals += 1;
      return approvals === 1
        ? { approved: false, reason: "Abusive language" }
        : { approved: true, reason: null };
    },
    publish: (message) => broadcasts.push(message),
  });

  const rejected = await postChat(endpoint, fanToken, "bad");
  const approved = await postChat(endpoint, fanToken, "good");
  assert.equal(rejected.status, 422);
  assert.equal(approved.status, 201);
  assert.equal(fake.createCalls.length, 1);
  assert.equal(broadcasts.length, 1);
});

test("moderation timeout or provider failure fails closed with 503", async (context) => {
  const fake = makeDatabase();
  const limiter = new ChatRateLimiter();
  let broadcasts = 0;
  const endpoint = await startApi(context, {
    database: fake.database,
    rateLimiter: limiter,
    moderate: async () => {
      throw new ModerationUnavailableError();
    },
    publish: () => {
      broadcasts += 1;
    },
  });
  const response = await postChat(endpoint, fanToken, "hello");

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    status: "error",
    message: "Message moderation is temporarily unavailable",
  });
  assert.equal(fake.createCalls.length, 0);
  assert.equal(broadcasts, 0);
  assert.equal((await postChat(endpoint, fanToken, "retry")).status, 503);
});

test("database persistence failure never broadcasts the message", async (context) => {
  const fake = makeDatabase({ persistenceFails: true });
  let broadcasts = 0;
  const endpoint = await startApi(context, {
    database: fake.database,
    moderate: async () => ({ approved: true, reason: null }),
    publish: () => {
      broadcasts += 1;
    },
  });
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    assert.equal((await postChat(endpoint, fanToken, "hello")).status, 500);
  } finally {
    console.error = originalConsoleError;
  }
  assert.equal(broadcasts, 0);
});

test("chat history returns only approved public fields in chronological order with pagination", async (context) => {
  const history: FakeMessage[] = [
    {
      id: "message-1",
      matchId: "demo",
      userId: "fan-1",
      text: "First",
      createdAt: new Date("2026-12-27T00:00:00.000Z"),
      moderationStatus: "APPROVED",
      moderationReason: null,
      user: { name: "Fan Name" },
    },
    {
      id: "message-2",
      matchId: "demo",
      userId: "fan-2",
      text: "Second",
      createdAt: new Date("2026-12-27T00:00:01.000Z"),
      moderationStatus: "APPROVED",
      moderationReason: null,
      user: { name: "Another Fan" },
    },
  ];
  history.push({
    id: "blocked-message",
    matchId: "demo",
    userId: "fan-1",
    text: "never public",
    createdAt: new Date("2026-12-27T00:00:02.000Z"),
    moderationStatus: "BLOCKED",
    moderationReason: "Internal moderation reason",
    user: { name: "Fan Name" },
  });
  history.push({
    id: "pending-message",
    matchId: "demo",
    userId: "fan-1",
    text: "still pending",
    createdAt: new Date("2026-12-27T00:00:03.000Z"),
    moderationStatus: "PENDING",
    moderationReason: null,
    user: { name: "Fan Name" },
  });
  const fake = makeDatabase({ history });
  const endpoint = await startApi(context, { database: fake.database });
  const response = await fetch(`${endpoint}/demo/chat?limit=1&offset=1`);
  const body = (await response.json()) as {
    messages: Array<Record<string, unknown>>;
    pagination: { limit: number; offset: number };
  };

  assert.equal(response.status, 200);
  assert.deepEqual(body.pagination, { limit: 1, offset: 1 });
  assert.equal(body.messages[0]?.id, "message-2");
  assert.equal(body.messages.length, 1);
  assert.equal("moderationReason" in (body.messages[0] ?? {}), false);
  assert.deepEqual(fake.historyCalls[0], {
    where: { matchId: "demo", moderationStatus: "APPROVED" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: 1,
    take: 1,
    select: {
      id: true,
      matchId: true,
      userId: true,
      text: true,
      createdAt: true,
      moderationStatus: true,
      user: { select: { name: true } },
    },
  });
});

test("empty and invalid history pagination work predictably", async (context) => {
  const fake = makeDatabase({ history: [] });
  const endpoint = await startApi(context, { database: fake.database });
  const empty = await fetch(`${endpoint}/demo/chat`);
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), {
    messages: [],
    pagination: { limit: 50, offset: 0 },
  });

  for (const query of [
    "limit=0",
    "limit=101",
    "offset=-1",
    "offset=100001",
    "limit=1.5",
    "offset=abc",
  ]) {
    assert.equal((await fetch(`${endpoint}/demo/chat?${query}`)).status, 400);
  }
});

test("missing match history returns 404", async (context) => {
  const fake = makeDatabase({ matchExists: false });
  const endpoint = await startApi(context, { database: fake.database });
  assert.equal((await fetch(`${endpoint}/missing/chat`)).status, 404);
});

test("rate limiter expires reservations at the ten-second rolling-window boundary", () => {
  const limiter = new ChatRateLimiter();
  for (let index = 0; index < 5; index += 1) {
    const reservation = limiter.reserve("fan-1", 1_000);
    assert.notEqual(reservation, null);
    limiter.commit("fan-1", reservation!, 1_000);
  }
  assert.equal(limiter.reserve("fan-1", 10_999), null);
  assert.notEqual(limiter.reserve("fan-1", 11_000), null);
});

test("rate limiter keeps in-flight reservations until completion or release", () => {
  const limiter = new ChatRateLimiter();
  const reservation = limiter.reserve("fan-1", 1_000);
  assert.notEqual(reservation, null);
  for (let index = 1; index < 5; index += 1) {
    assert.notEqual(limiter.reserve("fan-1", 100_000), null);
  }
  assert.equal(limiter.reserve("fan-1", 100_000), null);
  limiter.release("fan-1", reservation!);
  assert.notEqual(limiter.reserve("fan-1", 100_000), null);
});
