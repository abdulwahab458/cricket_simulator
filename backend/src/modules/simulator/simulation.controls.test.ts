import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "../../generated/prisma/client.js";
import { executeSimulationAction } from "./simulation.controller.js";
import { changeSimulationStatusWithinTransaction } from "./simulation.controls.js";
import { SimulationLoop } from "./simulation.loop.js";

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

test("restart waits for an in-flight delivery before changing the cycle", async () => {
  let releaseDelivery!: () => void;
  let signalDeliveryStarted!: () => void;
  const deliveryGate = new Promise<void>((resolve) => {
    releaseDelivery = resolve;
  });
  const deliveryStarted = new Promise<void>((resolve) => {
    signalDeliveryStarted = resolve;
  });
  const loop = new SimulationLoop(async () => {
    signalDeliveryStarted();
    await deliveryGate;
  }, 100000);
  loop.start();
  await deliveryStarted;

  let controlCalled = false;
  const restart = executeSimulationAction(
    "demo",
    "RESTART",
    async (_matchId, action) => {
      assert.equal(action, "RESTART");
      controlCalled = true;
      return {
        id: "demo",
        simulationStatus: "RUNNING" as const,
        currentCycleNumber: 2,
        currentInningsNumber: 1,
        nextSeq: 12,
      };
    },
    loop,
  );

  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(controlCalled, false);
  releaseDelivery();
  const result = await restart;
  assert.equal(controlCalled, true);
  assert.equal(result.nextSeq, 12);
  assert.equal(loop.isEnabled, true);
  await loop.stopAndWait();
});

test("a failed restart resumes a loop that was previously running", async () => {
  let releaseDelivery!: () => void;
  let signalDeliveryStarted!: () => void;
  const deliveryGate = new Promise<void>((resolve) => {
    releaseDelivery = resolve;
  });
  const deliveryStarted = new Promise<void>((resolve) => {
    signalDeliveryStarted = resolve;
  });
  const loop = new SimulationLoop(async () => {
    signalDeliveryStarted();
    await deliveryGate;
  }, 100000);
  loop.start();
  await deliveryStarted;

  const restart = executeSimulationAction(
    "demo",
    "RESTART",
    async () => {
      throw new Error("Database unavailable");
    },
    loop,
  );
  releaseDelivery();
  await assert.rejects(restart, /Database unavailable/);
  assert.equal(loop.isEnabled, true);
  await loop.stopAndWait();
});
