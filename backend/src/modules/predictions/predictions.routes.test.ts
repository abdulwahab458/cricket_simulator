import assert from "node:assert/strict";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { createToken } from "../auth/auth.helpers.js";
import { createApp } from "../../app.js";
import { createPredictionsRouter } from "./predictions.routes.js";
import { createPredictionsService } from "./predictions.service.js";

function makeDatabase(options?: {
  matchExists?: boolean;
  inningsStatus?: string;
  maxOverNumber?: number | null;
  duplicate?: boolean;
}) {
  const creates: Array<Record<string, unknown>> = [];
  const inningsStatus = options?.inningsStatus ?? "IN_PROGRESS";
  const transaction = {
    $queryRaw: async () =>
      options?.matchExists === false ? [] : [{ id: "demo" }],
    match: {
      findUnique: async () =>
        options?.matchExists === false
          ? null
          : { id: "demo", currentCycleNumber: 2 },
    },
    innings: {
      findUnique: async () =>
        options?.inningsStatus === "MISSING"
          ? null
          : { id: "innings-2-1", status: inningsStatus },
    },
    ball: {
      aggregate: async () => ({
        _max: { overNumber: options?.maxOverNumber ?? null },
      }),
    },
    prediction: {
      create: async (args: { data: Record<string, unknown> }) => {
        if (options?.duplicate) {
          throw { code: "P2002" };
        }
        creates.push(args.data);
        return {
          id: "prediction-1",
          status: "PENDING",
          ...args.data,
        };
      },
    },
  };
  const database = {
    $transaction: async <T>(
      callback: (client: Prisma.TransactionClient) => Promise<T>,
    ) => callback(transaction as unknown as Prisma.TransactionClient),
  } as unknown as typeof prisma;
  return { database, creates };
}

async function startApi(
  context: TestContext,
  database: typeof prisma,
): Promise<string> {
  const app = createApp(
    undefined,
    createPredictionsRouter(createPredictionsService(database)),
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
  return `http://127.0.0.1:${address.port}/api/matches/demo/predictions`;
}

const fanToken = createToken({
  id: "fan-1",
  name: "Fan One",
  email: "fan@example.test",
  role: "FAN",
});
const adminToken = createToken({
  id: "admin-1",
  name: "Admin",
  email: "admin@example.test",
  role: "ADMIN",
});

function auth(token: string): HeadersInit {
  return { authorization: `Bearer ${token}` };
}

test("FAN submits a valid prediction using the authenticated user ID", async (context) => {
  const { database, creates } = makeDatabase();
  const endpoint = await startApi(context, database);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { ...auth(fanToken), "content-type": "application/json" },
    body: JSON.stringify({
      innings: 1,
      over: 1,
      bucket: "ZERO_TO_FIVE",
      userId: "attacker",
    }),
  });

  assert.equal(response.status, 201);
  assert.equal(creates[0]?.userId, "fan-1");
  assert.equal(creates[0]?.inningsId, "innings-2-1");
  assert.equal(creates[0]?.matchId, "demo");
});

test("invalid bucket, missing fields, and invalid innings/over return 400", async (context) => {
  const { database } = makeDatabase();
  const endpoint = await startApi(context, database);
  const invalidBodies = [
    { innings: 1, over: 1, bucket: "INVALID" },
    { over: 1, bucket: "ZERO_TO_FIVE" },
    { innings: 3, over: 1, bucket: "ZERO_TO_FIVE" },
    { innings: 1, over: 0, bucket: "ZERO_TO_FIVE" },
    { innings: 1, over: 21, bucket: "ZERO_TO_FIVE" },
  ];

  for (const body of invalidBodies) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { ...auth(fanToken), "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 400);
  }
});

test("submission requires a FAN and rejects ADMIN or unauthenticated users", async (context) => {
  const { database } = makeDatabase();
  const endpoint = await startApi(context, database);

  const unauthenticated = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      innings: 1,
      over: 1,
      bucket: "ZERO_TO_FIVE",
    }),
  });
  const admin = await fetch(endpoint, {
    method: "POST",
    headers: { ...auth(adminToken), "content-type": "application/json" },
    body: JSON.stringify({
      innings: 1,
      over: 1,
      bucket: "ZERO_TO_FIVE",
    }),
  });

  assert.equal(unauthenticated.status, 401);
  assert.equal(admin.status, 403);
});

test("duplicate predictions return 409", async (context) => {
  const { database } = makeDatabase({ duplicate: true });
  const endpoint = await startApi(context, database);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { ...auth(fanToken), "content-type": "application/json" },
    body: JSON.stringify({
      innings: 1,
      over: 1,
      bucket: "ZERO_TO_FIVE",
    }),
  });

  assert.equal(response.status, 409);
});

test("predictions lock after the first delivery and only allow the next upcoming over", async (context) => {
  const { database } = makeDatabase({ maxOverNumber: 1 });
  const endpoint = await startApi(context, database);
  const pastOver = await fetch(endpoint, {
    method: "POST",
    headers: { ...auth(fanToken), "content-type": "application/json" },
    body: JSON.stringify({
      innings: 1,
      over: 1,
      bucket: "ZERO_TO_FIVE",
    }),
  });
  const nextOver = await fetch(endpoint, {
    method: "POST",
    headers: { ...auth(fanToken), "content-type": "application/json" },
    body: JSON.stringify({
      innings: 1,
      over: 2,
      bucket: "ZERO_TO_FIVE",
    }),
  });
  const futureOver = await fetch(endpoint, {
    method: "POST",
    headers: { ...auth(fanToken), "content-type": "application/json" },
    body: JSON.stringify({
      innings: 1,
      over: 3,
      bucket: "ZERO_TO_FIVE",
    }),
  });

  assert.equal(pastOver.status, 409);
  assert.equal(nextOver.status, 201);
  assert.equal(futureOver.status, 409);
});

test("completed or missing innings and missing matches reject predictions", async (context) => {
  const cases = [
    { matchExists: true, inningsStatus: "COMPLETED", expected: 409 },
    { matchExists: true, inningsStatus: "MISSING", expected: 409 },
    { matchExists: false, expected: 404 },
  ];
  for (const testCase of cases) {
    const { database } = makeDatabase(testCase);
    const endpoint = await startApi(context, database);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { ...auth(fanToken), "content-type": "application/json" },
      body: JSON.stringify({
        innings: 1,
        over: 1,
        bucket: "ZERO_TO_FIVE",
      }),
    });
    assert.equal(response.status, testCase.expected);
  }
});
