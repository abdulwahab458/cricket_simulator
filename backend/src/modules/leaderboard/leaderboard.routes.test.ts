import assert from "node:assert/strict";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import type { prisma } from "../../config/database.js";
import { createApp } from "../../app.js";
import { createLeaderboardRouter } from "./leaderboard.routes.js";
import { createLeaderboardService } from "./leaderboard.service.js";

function makeDatabase(options?: { matchExists?: boolean }) {
  const groupByArgs: Array<Record<string, unknown>> = [];
  const database = {
    match: {
      findUnique: async () =>
        options?.matchExists === false ? null : { id: "demo" },
    },
    prediction: {
      groupBy: async (args: Record<string, unknown>) => {
        groupByArgs.push(args);
        return [
          { userId: "user-b", _sum: { pointsAwarded: 20 } },
          { userId: "user-a", _sum: { pointsAwarded: 20 } },
          { userId: "user-c", _sum: { pointsAwarded: 3 } },
        ];
      },
    },
    user: {
      findMany: async () => [
        { id: "user-a", name: "Alex" },
        { id: "user-b", name: "Bri" },
        { id: "user-c", name: "Casey" },
      ],
    },
  } as unknown as typeof prisma;
  return { database, groupByArgs };
}

async function startApi(
  context: TestContext,
  database: typeof prisma,
): Promise<string> {
  const app = createApp(
    undefined,
    undefined,
    createLeaderboardRouter(createLeaderboardService(database)),
  );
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

test("leaderboard aggregates settled points, sorts descending, and resolves ties by user ID", async (context) => {
  const { database, groupByArgs } = makeDatabase();
  const endpoint = await startApi(context, database);
  const response = await fetch(`${endpoint}/demo/leaderboard`);
  const body = (await response.json()) as {
    matchId: string;
    leaderboard: Array<{ userId: string; name: string; points: number }>;
  };

  assert.equal(response.status, 200);
  assert.equal(body.matchId, "demo");
  assert.deepEqual(
    body.leaderboard.map(({ userId, name, points }) => [userId, name, points]),
    [
      ["user-a", "Alex", 20],
      ["user-b", "Bri", 20],
      ["user-c", "Casey", 3],
    ],
  );
  assert.deepEqual(groupByArgs[0], {
    by: ["userId"],
    where: { matchId: "demo", status: "SETTLED" },
    _sum: { pointsAwarded: true },
  });
});

test("leaderboard returns 404 for a missing match", async (context) => {
  const { database } = makeDatabase({ matchExists: false });
  const endpoint = await startApi(context, database);
  const response = await fetch(`${endpoint}/missing/leaderboard`);

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    status: "error",
    message: "Match not found",
  });
});
