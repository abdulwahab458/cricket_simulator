import type { Prisma, PredictionBucket } from "../../generated/prisma/client.js";

export type DeliveryForOverCompletion = {
  overNumber: number;
  isLegal: boolean;
};

const bucketOrder: PredictionBucket[] = [
  "ZERO_TO_FIVE",
  "SIX_TO_TEN",
  "ELEVEN_PLUS",
];

export function shouldSettleOver(
  legalBallsInOver: number,
  inningsEnded: boolean,
): boolean {
  return legalBallsInOver >= 6 || inningsEnded;
}

export function countLegalBallsInOver(
  deliveries: DeliveryForOverCompletion[],
  overNumber: number,
): number {
  return deliveries.reduce(
    (count, delivery) =>
      count + Number(delivery.overNumber === overNumber && delivery.isLegal),
    0,
  );
}

export function getPredictionPoints(
  prediction: PredictionBucket,
  actualRuns: number,
): number {
  const actualBucket: PredictionBucket =
    actualRuns <= 5
      ? "ZERO_TO_FIVE"
      : actualRuns <= 10
        ? "SIX_TO_TEN"
        : "ELEVEN_PLUS";
  const distance = Math.abs(
    bucketOrder.indexOf(prediction) - bucketOrder.indexOf(actualBucket),
  );
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

export async function settleOverPredictions(
  transaction: Prisma.TransactionClient,
  input: { matchId: string; inningsId: string; overNumber: number },
): Promise<number> {
  const pending = await transaction.prediction.findMany({
    where: {
      matchId: input.matchId,
      inningsId: input.inningsId,
      overNumber: input.overNumber,
      status: "PENDING",
    },
    select: { id: true, bucket: true },
  });
  if (pending.length === 0) {
    return 0;
  }

  const aggregate = await transaction.ball.aggregate({
    where: { inningsId: input.inningsId, overNumber: input.overNumber },
    _sum: { totalRuns: true },
  });
  const actualRuns = aggregate._sum.totalRuns ?? 0;
  const settledAt = new Date();
  let settledCount = 0;

  for (const prediction of pending) {
    const result = await transaction.prediction.updateMany({
      where: { id: prediction.id, status: "PENDING" },
      data: {
        actualRuns,
        pointsAwarded: getPredictionPoints(prediction.bucket, actualRuns),
        status: "SETTLED",
        settledAt,
      },
    });
    settledCount += result.count;
  }

  return settledCount;
}
