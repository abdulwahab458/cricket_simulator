import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { generateGeminiContent, GeminiUnavailableError } from "./gemini-client.js";
import {
  publishBallCommentary,
  type BallCommentaryEvent,
} from "./commentary.events.js";

type CommentaryDatabase = Pick<typeof prisma, "$transaction" | "ballCommentary">;
type CommentaryGenerator = typeof generateGeminiContent;
type CommentaryPublisher = typeof publishBallCommentary;
type CommentaryLogger = (message: string) => void;

const commentarySelect = {
  id: true,
  matchId: true,
  seq: true,
  overNumber: true,
  ballNumber: true,
  batterRuns: true,
  extraRuns: true,
  totalRuns: true,
  extraType: true,
  isLegal: true,
  dismissalType: true,
  striker: { select: { name: true } },
  nonStriker: { select: { name: true } },
  bowler: { select: { name: true } },
  dismissedPlayer: { select: { name: true } },
  innings: {
    select: {
      battingTeam: { select: { name: true } },
      bowlingTeam: { select: { name: true } },
    },
  },
};
type PersistedCommentaryBall = Prisma.BallGetPayload<{
  select: typeof commentarySelect;
}>;

function isShortSingleLine(value: string): boolean {
  return value.length > 0 && value.length <= 240 && !/[\r\n]/.test(value);
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export function createCommentaryService(dependencies?: {
  database?: CommentaryDatabase;
  generate?: CommentaryGenerator;
  publish?: CommentaryPublisher;
  logError?: CommentaryLogger;
}) {
  const database = dependencies?.database ?? prisma;
  const generate = dependencies?.generate ?? generateGeminiContent;
  const publish = dependencies?.publish ?? publishBallCommentary;
  const logError =
    dependencies?.logError ??
    ((message) => console.error(`Ball commentary ${message}`));

  return {
    async generateForBall(ballId: string): Promise<boolean> {
      let claimed: {
        commentaryId: string;
        ball: PersistedCommentaryBall;
      };
      try {
        claimed = await database.$transaction(async (transaction) => {
          const commentary = await transaction.ballCommentary.create({
            data: { ballId, status: "PENDING" },
            select: { id: true },
          });
          const ball = await transaction.ball.findUnique({
            where: { id: ballId },
            select: commentarySelect,
          });
          if (!ball) {
            throw new Error("Persisted ball was not found for commentary.");
          }
          return { commentaryId: commentary.id, ball };
        });
      } catch (error: unknown) {
        if (isUniqueConflict(error)) {
          return false;
        }
        throw error;
      }

      const { ball } = claimed;
      const delivery = {
        battingTeam: ball.innings.battingTeam.name,
        bowlingTeam: ball.innings.bowlingTeam.name,
        striker: ball.striker.name,
        nonStriker: ball.nonStriker.name,
        bowler: ball.bowler.name,
        batterRuns: ball.batterRuns,
        extraRuns: ball.extraRuns,
        totalRuns: ball.totalRuns,
        extraType: ball.extraType,
        legal: ball.isLegal,
        dismissalType: ball.dismissalType,
        dismissedPlayer: ball.dismissedPlayer?.name ?? null,
        over: ball.overNumber,
        ball: ball.ballNumber,
      };

      let commentary: string;
      try {
        const generated = await generate({
          systemInstruction: [
            "Write exactly one concise line of natural cricket commentary about the single persisted delivery in the supplied JSON.",
            "Use only facts present in that delivery data. Do not calculate or mention scores, run rates, totals, or statistics beyond the provided delivery runs.",
            "Do not invent field placements, emotions, crowd reactions, injuries, match situations, or past performances.",
            "Describe only supported outcomes such as batter runs, extras, legal status, or a recorded dismissal.",
            "Return only the commentary line, with no labels or quotation marks.",
          ].join(" "),
          userContent: JSON.stringify(delivery),
        });
        commentary = generated.trim();
        if (!isShortSingleLine(commentary)) {
          throw new Error("Gemini returned invalid commentary format.");
        }
      } catch (error: unknown) {
        await this.markFailed(claimed.commentaryId);
        if (!(error instanceof GeminiUnavailableError)) {
          logError("generation failed or returned invalid output");
        }
        return false;
      }

      const completion = await database.ballCommentary.updateMany({
        where: {
          id: claimed.commentaryId,
          status: "PENDING",
        },
        data: { commentary, status: "COMPLETED" },
      });
      if (completion.count !== 1) {
        return false;
      }

      const event: BallCommentaryEvent = {
        ballId: ball.id,
        matchId: ball.matchId,
        seq: ball.seq,
        commentary,
      };
      publish(event);
      return true;
    },

    async markPendingAsFailed(): Promise<number> {
      const result = await database.ballCommentary.updateMany({
        where: { status: "PENDING" },
        data: { status: "FAILED" },
      });
      return result.count;
    },

    async markFailed(commentaryId: string): Promise<void> {
      try {
        await database.ballCommentary.updateMany({
          where: { id: commentaryId, status: "PENDING" },
          data: { status: "FAILED" },
        });
      } catch {
        logError("could not record FAILED status");
        throw new Error("Could not record failed ball commentary.");
      }
    },
  };
}

export type CommentaryService = ReturnType<typeof createCommentaryService>;

export const commentaryService = createCommentaryService();
