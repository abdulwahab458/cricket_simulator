import assert from "node:assert/strict";
import test from "node:test";
import { simulateNextDelivery } from "./simulation.engine.js";

function result(settledPredictionCount: number) {
  return {
    generated: true,
    completedCycle: null,
    persistedBallEvent: null,
    settledPredictionCount,
  };
}

test("leaderboard refresh starts only after delivery transaction resolves", async () => {
  let transactionCommitted = false;
  let refreshed = false;

  await simulateNextDelivery(
    async () => {
      transactionCommitted = true;
      return result(1);
    },
    async (matchId) => {
      assert.equal(transactionCommitted, true);
      assert.equal(matchId, "demo");
      refreshed = true;
    },
  );

  assert.equal(refreshed, true);
});

test("no leaderboard refresh occurs without a settled prediction", async () => {
  let refreshCount = 0;
  await simulateNextDelivery(
    async () => result(0),
    async () => {
      refreshCount += 1;
    },
  );
  assert.equal(refreshCount, 0);
});

test("failed delivery transactions never trigger a leaderboard refresh", async () => {
  let refreshCount = 0;
  await assert.rejects(
    simulateNextDelivery(
      async () => {
        throw new Error("transaction rolled back");
      },
      async () => {
        refreshCount += 1;
      },
    ),
  );
  assert.equal(refreshCount, 0);
});
