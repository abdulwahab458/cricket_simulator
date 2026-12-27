import { prisma } from "../../config/database.js";
import { HttpError } from "../../utils/http-error.js";

export type PredictionBucket =
  | "ZERO_TO_FIVE"
  | "SIX_TO_TEN"
  | "ELEVEN_PLUS";

export function createPredictionsService(database: typeof prisma = prisma) {
  return {
    async submitPrediction(input: {
      matchId: string;
      userId: string;
      inningsNumber: number;
      overNumber: number;
      bucket: PredictionBucket;
    }) {
      try {
        return await database.$transaction(async (transaction) => {
          const lockedMatch = await transaction.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "Match" WHERE "id" = ${input.matchId} FOR UPDATE
          `;
          if (lockedMatch.length === 0) {
            throw new HttpError("Match not found", 404);
          }

          const match = await transaction.match.findUnique({
            where: { id: input.matchId },
            select: { id: true, currentCycleNumber: true },
          });
          if (!match) {
            throw new HttpError("Match not found", 404);
          }

          const innings = await transaction.innings.findUnique({
            where: {
              matchId_cycleNumber_inningsNumber: {
                matchId: input.matchId,
                cycleNumber: match.currentCycleNumber,
                inningsNumber: input.inningsNumber,
              },
            },
            select: { id: true, status: true },
          });
          if (!innings || innings.status !== "IN_PROGRESS") {
            throw new HttpError(
              "Innings is not available for predictions",
              409,
            );
          }

          const balls = await transaction.ball.aggregate({
            where: { inningsId: innings.id },
            _max: { overNumber: true },
          });
          const nextUpcomingOver = (balls._max.overNumber ?? 0) + 1;
          if (input.overNumber !== nextUpcomingOver) {
            throw new HttpError(
              "Predictions are only available for the next upcoming over",
              409,
            );
          }

          return transaction.prediction.create({
            data: {
              matchId: input.matchId,
              inningsId: innings.id,
              userId: input.userId,
              overNumber: input.overNumber,
              bucket: input.bucket,
            },
          });
        });
      } catch (error: unknown) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "P2002"
        ) {
          throw new HttpError(
            "A prediction for this innings and over already exists",
            409,
          );
        }
        throw error;
      }
    },
  };
}

export type PredictionsService = ReturnType<typeof createPredictionsService>;

export const predictionsService = createPredictionsService();
