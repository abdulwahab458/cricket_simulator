import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { HttpError } from "../../utils/http-error.js";
import { DEMO_MATCH_ID } from "./demo-initializer.js";
import { lockDemoMatch } from "./simulation.persistence.js";
import {
  statusAfterAction,
  type SimulationAction,
} from "./simulation.rules.js";

export type { SimulationAction } from "./simulation.rules.js";

export async function changeSimulationStatus(
  matchId: string,
  action: SimulationAction,
) {
  if (matchId !== DEMO_MATCH_ID) {
    throw new HttpError("Match not found", 404);
  }

  return prisma.$transaction(
    (transaction) =>
      changeSimulationStatusWithinTransaction(transaction, matchId, action),
    { maxWait: 10000, timeout: 15000 },
  );
}

export async function changeSimulationStatusWithinTransaction(
  transaction: Prisma.TransactionClient,
  matchId: string,
  action: SimulationAction,
) {
  if (matchId !== DEMO_MATCH_ID) {
    throw new HttpError("Match not found", 404);
  }

  const match = await lockDemoMatch(transaction);
  if (action === "RESTART") {
    const [currentInnings, firstInnings] = await Promise.all([
      transaction.innings.findUnique({
        where: {
          matchId_cycleNumber_inningsNumber: {
            matchId: DEMO_MATCH_ID,
            cycleNumber: match.currentCycleNumber,
            inningsNumber: match.currentInningsNumber,
          },
        },
      }),
      transaction.innings.findUnique({
        where: {
          matchId_cycleNumber_inningsNumber: {
            matchId: DEMO_MATCH_ID,
            cycleNumber: match.currentCycleNumber,
            inningsNumber: 1,
          },
        },
      }),
    ]);
    if (!currentInnings || !firstInnings) {
      throw new Error("The current match cycle cannot be restarted.");
    }

    const nextCycle = match.currentCycleNumber + 1;
    const timestamp = new Date();
    if (currentInnings.status === "IN_PROGRESS") {
      await transaction.innings.update({
        where: { id: currentInnings.id },
        data: { status: "COMPLETED", completedAt: timestamp },
      });
    }
    await transaction.innings.create({
      data: {
        matchId: DEMO_MATCH_ID,
        cycleNumber: nextCycle,
        inningsNumber: 1,
        battingTeamId: firstInnings.bowlingTeamId,
        bowlingTeamId: firstInnings.battingTeamId,
        status: "IN_PROGRESS",
        totalRuns: 0,
        wickets: 0,
        legalBalls: 0,
        extras: 0,
        startedAt: timestamp,
      },
    });
    return transaction.match.update({
      where: { id: DEMO_MATCH_ID },
      data: {
        simulationStatus: "RUNNING",
        currentCycleNumber: nextCycle,
        currentInningsNumber: 1,
      },
      select: {
        id: true,
        simulationStatus: true,
        currentCycleNumber: true,
        currentInningsNumber: true,
        nextSeq: true,
      },
    });
  }

  const simulationStatus = statusAfterAction(
    match.simulationStatus,
    action,
  );
  return transaction.match.update({
    where: { id: DEMO_MATCH_ID },
    data: { simulationStatus },
    select: {
      id: true,
      simulationStatus: true,
      currentCycleNumber: true,
      currentInningsNumber: true,
      nextSeq: true,
    },
  });
}

