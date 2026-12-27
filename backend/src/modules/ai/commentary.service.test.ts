import assert from "node:assert/strict";
import test from "node:test";
import type { prisma } from "../../config/database.js";
import { GeminiUnavailableError } from "./gemini-client.js";
import { createCommentaryService } from "./commentary.service.js";

function makeCommentaryDatabase(options?: { ballExists?: boolean }) {
  const rows = new Map<
    string,
    { id: string; ballId: string; status: string; commentary: string | null }
  >();
  let createCount = 0;
  let statusAtBroadcast: string | undefined;
  const ball = {
    id: "ball-1",
    matchId: "demo",
    seq: 17,
    overNumber: 3,
    ballNumber: 2,
    batterRuns: 4,
    extraRuns: 0,
    totalRuns: 4,
    extraType: null,
    isLegal: true,
    dismissalType: null,
    striker: { name: "Batter" },
    nonStriker: { name: "Partner" },
    bowler: { name: "Bowler" },
    dismissedPlayer: null,
    innings: {
      battingTeam: { name: "India" },
      bowlingTeam: { name: "Australia" },
    },
  };
  const transaction = {
    ballCommentary: {
      create: async (args: { data: { ballId: string; status: string } }) => {
        createCount += 1;
        if ([...rows.values()].some((row) => row.ballId === args.data.ballId)) {
          throw { code: "P2002" };
        }
        const row = {
          id: `commentary-${createCount}`,
          ballId: args.data.ballId,
          status: args.data.status,
          commentary: null,
        };
        rows.set(row.id, row);
        return row;
      },
    },
    ball: {
      findUnique: async () =>
        options?.ballExists === false ? null : ball,
    },
  };
  const database = {
    $transaction: async <T>(
      callback: (client: typeof transaction) => Promise<T>,
    ) => callback(transaction),
    ballCommentary: {
      updateMany: async (args: {
        where: { id?: string; status?: string };
        data: { status: string; commentary?: string };
      }) => {
        let count = 0;
        for (const row of rows.values()) {
          if (
            (args.where.id === undefined || row.id === args.where.id) &&
            (args.where.status === undefined || row.status === args.where.status)
          ) {
            row.status = args.data.status;
            row.commentary = args.data.commentary ?? row.commentary;
            count += 1;
          }
        }
        if (args.where.id) {
          statusAtBroadcast = rows.get(args.where.id)?.status;
        }
        return { count };
      },
    },
  } as unknown as typeof prisma;
  return {
    database,
    rows,
    getCreateCount: () => createCount,
    getStatusAtBroadcast: () => statusAtBroadcast,
  };
}

test("commentary uses persisted delivery data and broadcasts only after COMPLETED persistence", async () => {
  const fake = makeCommentaryDatabase();
  let request: { systemInstruction: string; userContent: string } | undefined;
  const events: Array<Record<string, unknown>> = [];
  const service = createCommentaryService({
    database: fake.database,
    generate: async (input) => {
      request = input;
      return "A crisp boundary from Batter.";
    },
    publish: (event) => {
      assert.equal(fake.getStatusAtBroadcast(), "COMPLETED");
      events.push(event);
    },
  });

  assert.equal(await service.generateForBall("ball-1"), true);
  assert.equal(fake.getCreateCount(), 1);
  assert.equal([...fake.rows.values()][0]?.status, "COMPLETED");
  assert.equal([...fake.rows.values()][0]?.commentary, "A crisp boundary from Batter.");
  assert.deepEqual(events[0], {
    ballId: "ball-1",
    matchId: "demo",
    seq: 17,
    commentary: "A crisp boundary from Batter.",
  });
  assert.match(request?.systemInstruction ?? "", /only facts present/i);
  const delivery = JSON.parse(request?.userContent ?? "{}") as Record<string, unknown>;
  assert.equal(delivery.battingTeam, "India");
  assert.equal(delivery.bowler, "Bowler");
  assert.equal(delivery.totalRuns, 4);
  assert.equal("score" in delivery, false);
});

test("duplicate ball events neither create another commentary nor call Gemini again", async () => {
  const fake = makeCommentaryDatabase();
  let generationCount = 0;
  const service = createCommentaryService({
    database: fake.database,
    generate: async () => {
      generationCount += 1;
      return "A boundary.";
    },
    publish: () => undefined,
  });

  assert.equal(await service.generateForBall("ball-1"), true);
  assert.equal(await service.generateForBall("ball-1"), false);
  assert.equal(fake.getCreateCount(), 2);
  assert.equal(generationCount, 1);
  assert.equal(fake.rows.size, 1);
});

test("Gemini failure and invalid multiline output mark commentary FAILED without broadcasting", async () => {
  for (const generate of [
    async () => {
      throw new GeminiUnavailableError();
    },
    async () => "First line\nSecond line",
  ]) {
    const fake = makeCommentaryDatabase();
    let broadcastCount = 0;
    const service = createCommentaryService({
      database: fake.database,
      generate,
      publish: () => {
        broadcastCount += 1;
      },
      logError: () => undefined,
    });

    assert.equal(await service.generateForBall("ball-1"), false);
    assert.equal([...fake.rows.values()][0]?.status, "FAILED");
    assert.equal(broadcastCount, 0);
  }
});

test("missing persisted ball fails without calling Gemini", async () => {
  const fake = makeCommentaryDatabase({ ballExists: false });
  let generationCount = 0;
  const service = createCommentaryService({
    database: fake.database,
    generate: async () => {
      generationCount += 1;
      return "Unexpected";
    },
    logError: () => undefined,
  });

  await assert.rejects(service.generateForBall("ball-1"));
  assert.equal(generationCount, 0);
});

test("unfinished commentary is marked FAILED at startup recovery", async () => {
  const fake = makeCommentaryDatabase();
  const service = createCommentaryService({
    database: fake.database,
    generate: async () => "A boundary.",
    publish: () => undefined,
  });
  await service.generateForBall("ball-1");
  const row = [...fake.rows.values()][0];
  if (row) {
    row.status = "PENDING";
  }
  assert.equal(await service.markPendingAsFailed(), 1);
  assert.equal(row?.status, "FAILED");
});
