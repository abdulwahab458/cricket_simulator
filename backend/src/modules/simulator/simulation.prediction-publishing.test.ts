import assert from "node:assert/strict";
import test from "node:test";
import { simulateNextDelivery } from "./simulation.engine.js";
import {
  subscribeToPersistedBalls,
  type BallEvent,
} from "./simulation.events.js";

function result(
  settledPredictionCount: number,
  persistedBallId: string | null = null,
  persistedBallEvent: BallEvent | null = null,
) {
  return {
    generated: true,
    completedCycle: null,
    persistedBallEvent,
    persistedBallId,
    settledPredictionCount,
  };
}

function ballEvent(): BallEvent {
  return {
    type: "ball",
    seq: 17,
    matchId: "demo",
    ball: {
      inningsId: "innings-1",
      seq: 17,
      overNumber: 3,
      ballNumber: 2,
      striker: { name: "Batter" },
      nonStriker: { name: "Partner" },
      bowler: { name: "Bowler" },
      batterRuns: 4,
      extraRuns: 0,
      totalRuns: 4,
      extraType: null,
      isLegal: true,
      dismissalType: null,
      dismissedPlayer: null,
      createdAt: new Date().toISOString(),
    },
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

test("commentary starts asynchronously after the committed ball is broadcast", async () => {
  let transactionCommitted = false;
  let scheduledCommentary: (() => void) | undefined;
  let resolveCommentary: ((value: boolean) => void) | undefined;
  const order: string[] = [];
  const unsubscribe = subscribeToPersistedBalls((event) => {
    assert.equal(transactionCommitted, true);
    order.push(`ball:${event.seq}`);
  });
  try {
    const generated = await simulateNextDelivery(
      async () => {
        transactionCommitted = true;
        return result(0, "ball-17", ballEvent());
      },
      async () => undefined,
      async (ballId) => {
        order.push(`commentary:${ballId}`);
        return new Promise<boolean>((resolve) => {
          resolveCommentary = resolve;
        });
      },
      (callback) => {
        scheduledCommentary = callback;
      },
    );

    assert.equal(generated, true);
    assert.deepEqual(order, ["ball:17"]);
    scheduledCommentary?.();
    assert.deepEqual(order, ["ball:17", "commentary:ball-17"]);
    resolveCommentary?.(true);
  } finally {
    unsubscribe();
  }
});

test("background commentary failure does not reject or delay simulation", async () => {
  let scheduledCommentary: (() => void) | undefined;
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const generated = await simulateNextDelivery(
      async () => result(0, "ball-17", ballEvent()),
      async () => undefined,
      async () => {
        throw new Error("commentary failure");
      },
      (callback) => {
        scheduledCommentary = callback;
      },
    );
    assert.equal(generated, true);
    scheduledCommentary?.();
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    console.error = originalConsoleError;
  }
});
