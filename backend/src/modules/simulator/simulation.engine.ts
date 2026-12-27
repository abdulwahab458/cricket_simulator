import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { DEMO_MATCH_ID } from "./demo-initializer.js";
import { lockDemoMatch } from "./simulation.persistence.js";
import {
  advanceBatterState,
  calculateScore,
  chooseOutcome,
  getCycleResult,
  getDeliveryPosition,
  getInningsEndReason,
  initialBatterState,
  nextInnings,
  selectNextBowler,
  type BallForBattingState,
  type BallForScore,
  type Batter,
  type Bowler,
  type CycleResult,
} from "./simulation.rules.js";
import {
  publishPersistedBall,
  type BallEvent,
} from "./simulation.events.js";
import {
  countLegalBallsInOver,
  settleOverPredictions,
  shouldSettleOver,
} from "../predictions/prediction-settlement.js";
import { leaderboardService } from "../leaderboard/leaderboard.service.js";
import { commentaryService } from "../ai/commentary.service.js";

type HistoricalBall = BallForScore &
  BallForBattingState & {
    bowlerId: string;
    overNumber: number;
    seq: number;
  };

function replayBatters(
  lineup: Batter[],
  balls: HistoricalBall[],
) {
  let state = initialBatterState(lineup);
  for (const ball of balls) {
    state = advanceBatterState(state, ball, lineup);
  }
  return state;
}

function countOversByBowler(balls: HistoricalBall[]): Map<string, number> {
  const bowlerByOver = new Map<number, string>();
  for (const ball of balls) {
    if (!bowlerByOver.has(ball.overNumber)) {
      bowlerByOver.set(ball.overNumber, ball.bowlerId);
    }
  }

  const oversByBowler = new Map<string, number>();
  for (const bowlerId of bowlerByOver.values()) {
    oversByBowler.set(bowlerId, (oversByBowler.get(bowlerId) ?? 0) + 1);
  }
  return oversByBowler;
}

async function completeInnings(
  transaction: Prisma.TransactionClient,
  innings: {
    id: string;
    matchId: string;
    cycleNumber: number;
    inningsNumber: number;
    battingTeamId: string;
    bowlingTeamId: string;
  },
  totalRuns: number,
): Promise<CycleResult | null> {
  let cycleResult: CycleResult | null = null;
  if (innings.inningsNumber === 2) {
    const firstInnings = await transaction.innings.findUnique({
      where: {
        matchId_cycleNumber_inningsNumber: {
          matchId: innings.matchId,
          cycleNumber: innings.cycleNumber,
          inningsNumber: 1,
        },
      },
    });
    if (!firstInnings) {
      throw new Error("The first innings is missing from the completed cycle.");
    }
    cycleResult = getCycleResult(
      firstInnings.totalRuns,
      totalRuns,
      firstInnings.battingTeamId,
      innings.battingTeamId,
    );
  }

  const timestamp = new Date();
  await transaction.innings.update({
    where: { id: innings.id },
    data: { status: "COMPLETED", completedAt: timestamp },
  });

  const next = nextInnings({
    cycleNumber: innings.cycleNumber,
    inningsNumber: innings.inningsNumber,
    battingTeamId: innings.battingTeamId,
    bowlingTeamId: innings.bowlingTeamId,
    totalRuns,
  });

  await transaction.innings.create({
    data: {
      matchId: innings.matchId,
      cycleNumber: next.cycleNumber,
      inningsNumber: next.inningsNumber,
      battingTeamId: next.battingTeamId,
      bowlingTeamId: next.bowlingTeamId,
      targetRuns: next.targetRuns,
      status: "IN_PROGRESS",
      startedAt: timestamp,
    },
  });

  await transaction.match.update({
    where: { id: DEMO_MATCH_ID },
    data: {
      currentCycleNumber: next.cycleNumber,
      currentInningsNumber: next.inningsNumber,
    },
  });
  return cycleResult;
}

export async function simulateDeliveryWithinTransaction(
  transaction: Prisma.TransactionClient,
  random: () => number = Math.random,
): Promise<{
  generated: boolean;
  completedCycle: CycleResult | null;
  persistedBallEvent: BallEvent | null;
  persistedBallId: string | null;
  settledPredictionCount: number;
}> {
  const match = await lockDemoMatch(transaction);
  if (match.simulationStatus !== "RUNNING") {
    return {
      generated: false,
      completedCycle: null,
      persistedBallEvent: null,
      persistedBallId: null,
      settledPredictionCount: 0,
    };
  }

  const innings = await transaction.innings.findUnique({
    where: {
      matchId_cycleNumber_inningsNumber: {
        matchId: DEMO_MATCH_ID,
        cycleNumber: match.currentCycleNumber,
        inningsNumber: match.currentInningsNumber,
      },
    },
  });
  if (!innings || innings.status !== "IN_PROGRESS") {
    throw new Error("The demo match has no active innings to simulate.");
  }

  const [battingTeam, bowlingTeam, historicalBalls] = await Promise.all([
    transaction.team.findUnique({
      where: { id: innings.battingTeamId },
      select: {
        players: {
          orderBy: { jerseyNumber: "asc" },
          select: { id: true, jerseyNumber: true },
        },
      },
    }),
    transaction.team.findUnique({
      where: { id: innings.bowlingTeamId },
      select: {
        players: {
          orderBy: { jerseyNumber: "asc" },
          select: { id: true, jerseyNumber: true, role: true },
        },
      },
    }),
    transaction.ball.findMany({
      where: { inningsId: innings.id },
      orderBy: { seq: "asc" },
      select: {
        seq: true,
        overNumber: true,
        ballNumber: true,
        strikerId: true,
        nonStrikerId: true,
        bowlerId: true,
        batterRuns: true,
        extraRuns: true,
        totalRuns: true,
        extraType: true,
        dismissedPlayerId: true,
        isLegal: true,
      },
    }),
  ]);
  if (!battingTeam || !bowlingTeam) {
    throw new Error("The active innings references a missing team.");
  }

  const lineup: Batter[] = battingTeam.players;
  const availableBowlers: Bowler[] = bowlingTeam.players.filter(
    (player) => player.role === "BOWLER" || player.role === "ALL_ROUNDER",
  );
  if (availableBowlers.length === 0) {
    throw new Error("The bowling team has no eligible bowlers.");
  }

  const history: HistoricalBall[] = historicalBalls;
  const score = calculateScore(history);
  const state = replayBatters(lineup, history);
  const position = getDeliveryPosition(score.legalBalls);
  const latestBall = history.at(-1);
  const oversByBowler = countOversByBowler(history);
  const bowlerId =
    latestBall?.overNumber === position.overNumber
      ? latestBall.bowlerId
      : selectNextBowler(
          availableBowlers,
          oversByBowler,
          latestBall?.bowlerId ?? null,
          random,
        );
  const outcome = chooseOutcome(random);
  const dismissedPlayerId =
    outcome.dismissedPosition === "striker"
      ? state.strikerId
      : outcome.dismissedPosition === "nonStriker"
        ? state.nonStrikerId
        : null;

  const ballData = {
    matchId: DEMO_MATCH_ID,
    inningsId: innings.id,
    seq: match.nextSeq,
    overNumber: position.overNumber,
    ballNumber: position.ballNumber,
    strikerId: state.strikerId,
    nonStrikerId: state.nonStrikerId,
    bowlerId,
    dismissedPlayerId,
    batterRuns: outcome.batterRuns,
    extraRuns: outcome.extraRuns,
    totalRuns: outcome.batterRuns + outcome.extraRuns,
    extraType: outcome.extraType,
    dismissalType: outcome.dismissalType,
    isLegal: outcome.isLegal,
  };
  const createdBall = await transaction.ball.create({
    data: ballData,
    include: {
      striker: {
        select: { id: true, name: true, role: true, teamId: true },
      },
      nonStriker: {
        select: { id: true, name: true, role: true, teamId: true },
      },
      bowler: {
        select: { id: true, name: true, role: true, teamId: true },
      },
      dismissedPlayer: {
        select: { id: true, name: true, role: true, teamId: true },
      },
    },
  });
  const newScore = calculateScore([...history, createdBall]);

  await transaction.innings.update({
    where: { id: innings.id },
    data: newScore,
  });
  await transaction.match.update({
    where: { id: DEMO_MATCH_ID },
    data: { nextSeq: match.nextSeq + 1 },
  });

  const inningsEndReason = getInningsEndReason(newScore, innings.targetRuns);
  const legalBallsInOver = countLegalBallsInOver(
    [...historicalBalls, createdBall],
    createdBall.overNumber,
  );
  let settledPredictionCount = 0;
  if (shouldSettleOver(legalBallsInOver, inningsEndReason !== null)) {
    settledPredictionCount = await settleOverPredictions(transaction, {
      matchId: innings.matchId,
      inningsId: innings.id,
      overNumber: createdBall.overNumber,
    });
  }

  let completedCycle: CycleResult | null = null;
  if (inningsEndReason !== null) {
    completedCycle = await completeInnings(
      transaction,
      innings,
      newScore.totalRuns,
    );
  }
  const persistedBallEvent: BallEvent = {
    type: "ball",
    seq: createdBall.seq,
    matchId: DEMO_MATCH_ID,
    ball: {
      inningsId: createdBall.inningsId,
      seq: createdBall.seq,
      overNumber: createdBall.overNumber,
      ballNumber: createdBall.ballNumber,
      striker: createdBall.striker,
      nonStriker: createdBall.nonStriker,
      bowler: createdBall.bowler,
      batterRuns: createdBall.batterRuns,
      extraRuns: createdBall.extraRuns,
      totalRuns: createdBall.totalRuns,
      extraType: createdBall.extraType,
      isLegal: createdBall.isLegal,
      dismissalType: createdBall.dismissalType,
      dismissedPlayer: createdBall.dismissedPlayer,
      createdAt: createdBall.createdAt.toISOString(),
    },
  };
  return {
    generated: true,
    completedCycle,
    persistedBallEvent,
    persistedBallId: createdBall.id,
    settledPredictionCount,
  };
}

type SimulatedDelivery = {
  generated: boolean;
  completedCycle: CycleResult | null;
  persistedBallEvent: BallEvent | null;
  persistedBallId: string | null;
  settledPredictionCount: number;
};

type CommentaryScheduler = (callback: () => void) => void;

export async function simulateNextDelivery(
  runTransaction: () => Promise<SimulatedDelivery> = () =>
    prisma.$transaction(
      (transaction) => simulateDeliveryWithinTransaction(transaction),
      {
        maxWait: 5000,
        timeout: 10000,
        isolationLevel: "ReadCommitted",
      },
    ),
  refreshLeaderboard: (matchId: string) => Promise<void> = (matchId) =>
    leaderboardService.refreshAndPublish(matchId),
  generateCommentary: (ballId: string) => Promise<boolean> = (ballId) =>
    commentaryService.generateForBall(ballId),
  scheduleCommentary: CommentaryScheduler = (callback) => {
    setImmediate(callback);
  },
): Promise<boolean> {
  const result = await runTransaction();
  if (result.completedCycle) {
    console.info(
      `Demo cycle result: ${result.completedCycle.tied ? "tied" : `winner ${result.completedCycle.winnerTeamId}`}.`,
    );
  }
  if (result.persistedBallEvent) {
    const persistedBallId = result.persistedBallId;
    try {
      publishPersistedBall(result.persistedBallEvent);
    } finally {
      if (persistedBallId) {
        try {
          scheduleCommentary(() => {
            void generateCommentary(persistedBallId).catch(() => {
              console.error("Failed to generate commentary for a persisted ball.");
            });
          });
        } catch {
          console.error("Failed to schedule commentary for a persisted ball.");
        }
      }
    }
  }
  if (result.settledPredictionCount > 0) {
    void refreshLeaderboard(DEMO_MATCH_ID).catch((error: unknown) => {
      console.error("Failed to publish the updated leaderboard:", error);
    });
  }
  return result.generated;
}

