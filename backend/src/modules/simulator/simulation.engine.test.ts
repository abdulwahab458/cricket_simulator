import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "../../generated/prisma/client.js";
import { simulateDeliveryWithinTransaction } from "./simulation.engine.js";

test("delivery creation uses match nextSeq and updates scoreboard in its transaction", async () => {
  const ballCreates: Array<Record<string, unknown>> = [];
  const inningsUpdates: Array<Record<string, unknown>> = [];
  const matchUpdates: Array<Record<string, unknown>> = [];
  const battingPlayers = Array.from({ length: 11 }, (_, index) => ({
    id: `batter-${index + 1}`,
    jerseyNumber: index + 1,
  }));
  const bowlingPlayers = [
    { id: "bowler-1", jerseyNumber: 1, role: "BOWLER" },
    { id: "bowler-2", jerseyNumber: 2, role: "ALL_ROUNDER" },
  ];

  const transaction = {
    $queryRaw: async () => [{ id: "demo" }],
    match: {
      findUnique: async () => ({
        simulationStatus: "RUNNING",
        currentCycleNumber: 1,
        currentInningsNumber: 1,
        nextSeq: 37,
      }),
      update: async (args: Record<string, unknown>) => {
        matchUpdates.push(args);
      },
    },
    innings: {
      findUnique: async () => ({
        id: "innings-1",
        matchId: "demo",
        cycleNumber: 1,
        inningsNumber: 1,
        battingTeamId: "india",
        bowlingTeamId: "australia",
        status: "IN_PROGRESS",
        totalRuns: 0,
        wickets: 0,
        legalBalls: 0,
        extras: 0,
        targetRuns: null,
      }),
      update: async (args: Record<string, unknown>) => {
        inningsUpdates.push(args);
      },
    },
    team: {
      findUnique: async (args: { where: { id: string } }) => ({
        players:
          args.where.id === "india" ? battingPlayers : bowlingPlayers,
      }),
    },
    ball: {
      findMany: async () => [],
      create: async (args: { data: Record<string, unknown> }) => {
        ballCreates.push(args.data);
        return {
          id: "ball-37",
          createdAt: new Date(),
          ...args.data,
        };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const result = await simulateDeliveryWithinTransaction(
    transaction,
    () => 0,
  );

  assert.equal(result.generated, true);
  assert.equal(result.persistedBallEvent?.ball.inningsId, "innings-1");
  assert.equal(ballCreates.length, 1);
  assert.deepEqual(ballCreates[0], {
    matchId: "demo",
    inningsId: "innings-1",
    seq: 37,
    overNumber: 1,
    ballNumber: 1,
    strikerId: "batter-1",
    nonStrikerId: "batter-2",
    bowlerId: "bowler-1",
    dismissedPlayerId: null,
    batterRuns: 0,
    extraRuns: 0,
    totalRuns: 0,
    extraType: null,
    dismissalType: null,
    isLegal: true,
  });
  assert.deepEqual(inningsUpdates, [
    {
      where: { id: "innings-1" },
      data: { totalRuns: 0, wickets: 0, legalBalls: 1, extras: 0 },
    },
  ]);
  assert.deepEqual(matchUpdates, [
    { where: { id: "demo" }, data: { nextSeq: 38 } },
  ]);
});

test("a paused match does not create a delivery or change its sequence", async () => {
  const transaction = {
    $queryRaw: async () => [{ id: "demo" }],
    match: {
      findUnique: async () => ({
        simulationStatus: "PAUSED",
        currentCycleNumber: 1,
        currentInningsNumber: 1,
        nextSeq: 37,
      }),
    },
  } as unknown as Prisma.TransactionClient;

  const result = await simulateDeliveryWithinTransaction(transaction);
  assert.equal(result.generated, false);
});

test("the 120th legal delivery completes the innings and creates its chase", async () => {
  const battingPlayers = Array.from({ length: 11 }, (_, index) => ({
    id: `batter-${index + 1}`,
    jerseyNumber: index + 1,
  }));
  const bowlingPlayers = Array.from({ length: 5 }, (_, index) => ({
    id: `bowler-${index + 1}`,
    jerseyNumber: index + 1,
    role: "BOWLER",
  }));
  const historicalBalls = Array.from({ length: 119 }, (_, index) => {
    const overNumber = Math.floor(index / 6) + 1;
    return {
      seq: index + 1,
      overNumber,
      ballNumber: (index % 6) + 1,
      strikerId: "batter-1",
      nonStrikerId: "batter-2",
      bowlerId: `bowler-${((overNumber - 1) % 5) + 1}`,
      batterRuns: 0,
      extraRuns: 0,
      totalRuns: 0,
      extraType: null,
      dismissedPlayerId: null,
      isLegal: true,
    };
  });
  const inningsCreates: Array<Record<string, unknown>> = [];
  const inningsUpdates: Array<Record<string, unknown>> = [];
  const matchUpdates: Array<Record<string, unknown>> = [];
  const transaction = {
    $queryRaw: async () => [{ id: "demo" }],
    match: {
      findUnique: async () => ({
        simulationStatus: "RUNNING",
        currentCycleNumber: 1,
        currentInningsNumber: 1,
        nextSeq: 120,
      }),
      update: async (args: Record<string, unknown>) => {
        matchUpdates.push(args);
      },
    },
    innings: {
      findUnique: async () => ({
        id: "innings-1",
        matchId: "demo",
        cycleNumber: 1,
        inningsNumber: 1,
        battingTeamId: "india",
        bowlingTeamId: "australia",
        status: "IN_PROGRESS",
        totalRuns: 0,
        wickets: 0,
        legalBalls: 119,
        extras: 0,
        targetRuns: null,
      }),
      update: async (args: Record<string, unknown>) => {
        inningsUpdates.push(args);
      },
      create: async (args: Record<string, unknown>) => {
        inningsCreates.push(args);
      },
    },
    team: {
      findUnique: async (args: { where: { id: string } }) => ({
        players: args.where.id === "india" ? battingPlayers : bowlingPlayers,
      }),
    },
    ball: {
      findMany: async () => historicalBalls,
      create: async (args: { data: Record<string, unknown> }) => ({
        id: "ball-120",
        createdAt: new Date(),
        ...args.data,
      }),
      aggregate: async () => ({ _sum: { totalRuns: 0 } }),
    },
    prediction: {
      findMany: async () => [],
    },
  } as unknown as Prisma.TransactionClient;

  const result = await simulateDeliveryWithinTransaction(
    transaction,
    () => 0,
  );

  assert.equal(result.generated, true);
  assert.deepEqual(inningsUpdates[0], {
    where: { id: "innings-1" },
    data: { totalRuns: 0, wickets: 0, legalBalls: 120, extras: 0 },
  });
  assert.deepEqual(inningsUpdates[1]?.where, { id: "innings-1" });
  assert.equal(
    (inningsUpdates[1]?.data as { status: string }).status,
    "COMPLETED",
  );
  assert.ok(
    (inningsUpdates[1]?.data as { completedAt: Date }).completedAt instanceof
      Date,
  );
  const { startedAt, ...secondInningsData } = inningsCreates[0]?.data as {
    startedAt: Date;
    matchId: string;
    cycleNumber: number;
    inningsNumber: number;
    battingTeamId: string;
    bowlingTeamId: string;
    targetRuns: number;
    status: string;
  };
  assert.deepEqual(secondInningsData, {
    matchId: "demo",
    cycleNumber: 1,
    inningsNumber: 2,
    battingTeamId: "australia",
    bowlingTeamId: "india",
    targetRuns: 1,
    status: "IN_PROGRESS",
  });
  assert.ok(startedAt instanceof Date);
  assert.deepEqual(matchUpdates, [
    { where: { id: "demo" }, data: { nextSeq: 121 } },
    {
      where: { id: "demo" },
      data: { currentCycleNumber: 1, currentInningsNumber: 2 },
    },
  ]);
});

test("an early completed chase settles predictions for its partial final over", async () => {
  const battingPlayers = Array.from({ length: 11 }, (_, index) => ({
    id: `batter-${index + 1}`,
    jerseyNumber: index + 1,
  }));
  const bowlingPlayers = [
    { id: "bowler-1", jerseyNumber: 1, role: "BOWLER" },
  ];
  const historicalBalls = [1, 2].map((ballNumber) => ({
    seq: ballNumber,
    overNumber: 1,
    ballNumber,
    strikerId: "batter-1",
    nonStrikerId: "batter-2",
    bowlerId: "bowler-1",
    batterRuns: 0,
    extraRuns: 0,
    totalRuns: 0,
    extraType: null,
    dismissedPlayerId: null,
    isLegal: true,
  }));
  const settlements: Array<Record<string, unknown>> = [];
  const transaction = {
    $queryRaw: async () => [{ id: "demo" }],
    match: {
      findUnique: async () => ({
        simulationStatus: "RUNNING",
        currentCycleNumber: 1,
        currentInningsNumber: 2,
        nextSeq: 3,
      }),
      update: async () => undefined,
    },
    innings: {
      findUnique: async (args: {
        where: {
          matchId_cycleNumber_inningsNumber: {
            inningsNumber: number;
          };
        };
      }) =>
        args.where.matchId_cycleNumber_inningsNumber.inningsNumber === 2
          ? {
              id: "innings-2",
              matchId: "demo",
              cycleNumber: 1,
              inningsNumber: 2,
              battingTeamId: "australia",
              bowlingTeamId: "india",
              status: "IN_PROGRESS",
              totalRuns: 0,
              wickets: 0,
              legalBalls: 2,
              extras: 0,
              targetRuns: 1,
            }
          : {
              totalRuns: 0,
              battingTeamId: "india",
            },
      update: async () => undefined,
      create: async () => undefined,
    },
    team: {
      findUnique: async (args: { where: { id: string } }) => ({
        players:
          args.where.id === "australia" ? battingPlayers : bowlingPlayers,
      }),
    },
    ball: {
      findMany: async () => historicalBalls,
      create: async (args: {
        data: Record<string, unknown>;
      }) => ({
        id: "ball-3",
        createdAt: new Date(),
        striker: { id: "batter-1", name: "Batter One", role: "BATTER", teamId: "australia" },
        nonStriker: { id: "batter-2", name: "Batter Two", role: "BATTER", teamId: "australia" },
        bowler: { id: "bowler-1", name: "Bowler One", role: "BOWLER", teamId: "india" },
        dismissedPlayer: null,
        ...args.data,
      }),
      aggregate: async () => ({ _sum: { totalRuns: 1 } }),
    },
    prediction: {
      findMany: async () => [{ id: "prediction-1", bucket: "ZERO_TO_FIVE" }],
      updateMany: async (args: Record<string, unknown>) => {
        settlements.push(args);
        return { count: 1 };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const result = await simulateDeliveryWithinTransaction(
    transaction,
    () => 0.36,
  );

  assert.equal(result.settledPredictionCount, 1);
  assert.deepEqual(settlements[0]?.where, {
    id: "prediction-1",
    status: "PENDING",
  });
  assert.equal(
    (settlements[0]?.data as { actualRuns: number }).actualRuns,
    1,
  );
  assert.equal(
    (settlements[0]?.data as { status: string }).status,
    "SETTLED",
  );
});
