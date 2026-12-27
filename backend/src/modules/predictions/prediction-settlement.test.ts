import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma, PredictionBucket } from "../../generated/prisma/client.js";
import {
  countLegalBallsInOver,
  getPredictionPoints,
  settleOverPredictions,
  shouldSettleOver,
} from "./prediction-settlement.js";

type StoredPrediction = {
  id: string;
  bucket: PredictionBucket;
  status: "PENDING" | "SETTLED";
  actualRuns?: number;
  pointsAwarded?: number;
};

type StoredDelivery = {
  inningsId: string;
  overNumber: number;
  batterRuns: number;
  extraRuns: number;
  totalRuns: number;
};

function makeTransaction(
  deliveries: number | StoredDelivery[],
  predictions: StoredPrediction[],
) {
  const aggregateCalls: Array<{ inningsId: string; overNumber: number }> = [];
  const updateCalls: Array<{
    where: { id: string; status: string };
    data: {
      actualRuns: number;
      pointsAwarded: number;
      status: string;
      settledAt: Date;
    };
  }> = [];
  const transaction = {
    prediction: {
      findMany: async (args: {
        where: { matchId: string; inningsId: string; overNumber: number; status: string };
      }) =>
        predictions
          .filter(
            (prediction) =>
              args.where.status === prediction.status &&
              prediction.status === "PENDING",
          )
          .map(({ id, bucket }) => ({ id, bucket })),
      updateMany: async (args: {
        where: { id: string; status: string };
        data: {
          actualRuns: number;
          pointsAwarded: number;
          status: string;
          settledAt: Date;
        };
      }) => {
        updateCalls.push(args);
        const prediction = predictions.find(
          (candidate) => candidate.id === args.where.id,
        );
        if (!prediction || prediction.status !== args.where.status) {
          return { count: 0 };
        }
        Object.assign(prediction, args.data);
        return { count: 1 };
      },
    },
    ball: {
      aggregate: async (args: {
        where: { inningsId: string; overNumber: number };
      }) => {
        aggregateCalls.push(args.where);
        const totalRuns = Array.isArray(deliveries)
          ? deliveries
              .filter(
                (delivery) =>
                  delivery.inningsId === args.where.inningsId &&
                  delivery.overNumber === args.where.overNumber,
              )
              .reduce((sum, delivery) => sum + delivery.totalRuns, 0)
          : deliveries;
        return { _sum: { totalRuns } };
      },
    },
  } as unknown as Prisma.TransactionClient;
  return { transaction, predictions, aggregateCalls, updateCalls };
}

test("settlement awards exact, adjacent, and non-adjacent bucket points", async () => {
  assert.equal(getPredictionPoints("ZERO_TO_FIVE", 4), 10);
  assert.equal(getPredictionPoints("SIX_TO_TEN", 4), 3);
  assert.equal(getPredictionPoints("ELEVEN_PLUS", 4), 0);
  assert.equal(getPredictionPoints("SIX_TO_TEN", 11), 3);
  assert.equal(getPredictionPoints("ELEVEN_PLUS", 11), 10);
});

test("settlement includes all runs and scopes scoring to the target innings and over", async () => {
  const { transaction, predictions, aggregateCalls } = makeTransaction(
    [
      {
        inningsId: "innings-2",
        overNumber: 3,
        batterRuns: 4,
        extraRuns: 0,
        totalRuns: 4,
      },
      {
        inningsId: "innings-2",
        overNumber: 3,
        batterRuns: 0,
        extraRuns: 1,
        totalRuns: 1,
      },
      {
        inningsId: "innings-2",
        overNumber: 3,
        batterRuns: 1,
        extraRuns: 1,
        totalRuns: 2,
      },
      {
        inningsId: "other-innings",
        overNumber: 3,
        batterRuns: 10,
        extraRuns: 0,
        totalRuns: 10,
      },
      {
        inningsId: "innings-2",
        overNumber: 2,
        batterRuns: 10,
        extraRuns: 0,
        totalRuns: 10,
      },
    ],
    [{ id: "p1", bucket: "SIX_TO_TEN", status: "PENDING" }],
  );

  const count = await settleOverPredictions(transaction, {
    matchId: "match-1",
    inningsId: "innings-2",
    overNumber: 3,
  });

  assert.equal(count, 1);
  assert.deepEqual(aggregateCalls, [{ inningsId: "innings-2", overNumber: 3 }]);
  assert.equal(predictions[0]?.actualRuns, 7);
  assert.equal(predictions[0]?.pointsAwarded, 10);
  assert.equal(predictions[0]?.status, "SETTLED");
});

test("over completion counts six legal balls and ignores wides/no-balls", () => {
  const deliveries = [
    ...Array.from({ length: 5 }, () => ({ overNumber: 1, isLegal: true })),
    { overNumber: 1, isLegal: false },
    { overNumber: 1, isLegal: false },
  ];
  assert.equal(countLegalBallsInOver(deliveries, 1), 5);
  assert.equal(shouldSettleOver(countLegalBallsInOver(deliveries, 1), false), false);
  assert.equal(
    shouldSettleOver(
      countLegalBallsInOver([...deliveries, { overNumber: 1, isLegal: true }], 1),
      false,
    ),
    true,
  );
  assert.equal(shouldSettleOver(2, true), true);
});

test("settlement is idempotent and conditional updates award points once", async () => {
  const { transaction, predictions, updateCalls } = makeTransaction(8, [
    { id: "p1", bucket: "SIX_TO_TEN", status: "PENDING" },
  ]);
  const input = { matchId: "match-1", inningsId: "innings-1", overNumber: 1 };

  assert.equal(await settleOverPredictions(transaction, input), 1);
  assert.equal(await settleOverPredictions(transaction, input), 0);
  assert.equal(predictions[0]?.pointsAwarded, 10);
  assert.equal(updateCalls.length, 1);
});

test("concurrent settlements cannot settle a pending prediction twice", async () => {
  const { transaction, predictions } = makeTransaction(4, [
    { id: "p1", bucket: "ZERO_TO_FIVE", status: "PENDING" },
  ]);
  const input = { matchId: "match-1", inningsId: "innings-1", overNumber: 1 };

  const counts = await Promise.all([
    settleOverPredictions(transaction, input),
    settleOverPredictions(transaction, input),
  ]);

  assert.equal(counts.reduce((total, count) => total + count, 0), 1);
  assert.equal(predictions[0]?.status, "SETTLED");
  assert.equal(predictions[0]?.pointsAwarded, 10);
});
