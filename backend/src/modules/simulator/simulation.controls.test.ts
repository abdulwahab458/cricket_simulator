import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "../../generated/prisma/client.js";
import { changeSimulationStatusWithinTransaction } from "./simulation.controls.js";

test("restart creates a reversed fresh cycle and preserves the global sequence", async () => {
  const inningsUpdates: Array<Record<string, unknown>> = [];
  const inningsCreates: Array<Record<string, unknown>> = [];
  const matchUpdates: Array<Record<string, unknown>> = [];
  const currentInnings = {
    id: "cycle-4-innings-2",
    status: "IN_PROGRESS",
  };
  const firstInnings = {
    id: "cycle-4-innings-1",
    battingTeamId: "india",
    bowlingTeamId: "australia",
  };
  const transaction = {
    $queryRaw: async () => [{ id: "demo" }],
    match: {
      findUnique: async () => ({
        currentCycleNumber: 4,
        currentInningsNumber: 2,
        nextSeq: 77,
        simulationStatus: "PAUSED",
      }),
      update: async (args: Record<string, unknown>) => {
        matchUpdates.push(args);
        return {
          id: "demo",
          currentCycleNumber: 5,
          currentInningsNumber: 1,
          nextSeq: 77,
          simulationStatus: "RUNNING",
        };
      },
    },
    innings: {
      findUnique: async (args: {
        where: { matchId_cycleNumber_inningsNumber: { inningsNumber: number } };
      }) =>
        args.where.matchId_cycleNumber_inningsNumber.inningsNumber === 1
          ? firstInnings
          : currentInnings,
      update: async (args: Record<string, unknown>) => {
        inningsUpdates.push(args);
      },
      create: async (args: Record<string, unknown>) => {
        inningsCreates.push(args);
      },
    },
  } as unknown as Prisma.TransactionClient;

  const result = await changeSimulationStatusWithinTransaction(
    transaction,
    "demo",
    "RESTART",
  );

  assert.equal(result.simulationStatus, "RUNNING");
  assert.equal(result.nextSeq, 77);
  assert.deepEqual(inningsUpdates[0]?.where, { id: "cycle-4-innings-2" });
  assert.equal(
    (inningsUpdates[0]?.data as { status: string }).status,
    "COMPLETED",
  );
  const newInnings = inningsCreates[0]?.data as {
    matchId: string;
    cycleNumber: number;
    inningsNumber: number;
    battingTeamId: string;
    bowlingTeamId: string;
    status: string;
    totalRuns: number;
    wickets: number;
    legalBalls: number;
    startedAt: Date;
  };
  assert.deepEqual(
    {
      matchId: newInnings.matchId,
      cycleNumber: newInnings.cycleNumber,
      inningsNumber: newInnings.inningsNumber,
      battingTeamId: newInnings.battingTeamId,
      bowlingTeamId: newInnings.bowlingTeamId,
      status: newInnings.status,
      totalRuns: newInnings.totalRuns,
      wickets: newInnings.wickets,
      legalBalls: newInnings.legalBalls,
    },
    {
      matchId: "demo",
      cycleNumber: 5,
      inningsNumber: 1,
      battingTeamId: "australia",
      bowlingTeamId: "india",
      status: "IN_PROGRESS",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
    },
  );
  assert.ok(newInnings.startedAt instanceof Date);
  assert.deepEqual(matchUpdates[0]?.data, {
    simulationStatus: "RUNNING",
    currentCycleNumber: 5,
    currentInningsNumber: 1,
  });
});
