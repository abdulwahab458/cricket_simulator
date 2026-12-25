import { prisma } from "../../config/database.js";
import { getOvers, getRunRate } from "../simulator/simulation.rules.js";

export function listMatches() {
  return prisma.match.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      format: true,
      status: true,
      simulationStatus: true,
      nextSeq: true,
      currentCycleNumber: true,
      currentInningsNumber: true,
      homeTeam: {
        select: {
          id: true,
          name: true,
          shortName: true,
        },
      },
      awayTeam: {
        select: {
          id: true,
          name: true,
          shortName: true,
        },
      },
      innings: {
        where: { status: "IN_PROGRESS" },
        orderBy: [{ cycleNumber: "desc" }, { inningsNumber: "desc" }],
        select: {
          id: true,
          cycleNumber: true,
          inningsNumber: true,
          status: true,
          totalRuns: true,
          wickets: true,
          legalBalls: true,
          extras: true,
          targetRuns: true,
          battingTeam: {
            select: {
              id: true,
              name: true,
              shortName: true,
            },
          },
          bowlingTeam: {
            select: {
              id: true,
              name: true,
              shortName: true,
            },
          },
        },
      },
    },
  }).then((matches) =>
    matches.map((match) => ({
      ...match,
      innings: match.innings.map((innings) => ({
        ...innings,
        overs: getOvers(innings.legalBalls),
        runRate: getRunRate({
          totalRuns: innings.totalRuns,
          legalBalls: innings.legalBalls,
          wickets: innings.wickets,
          extras: innings.extras,
        }),
      })),
    })),
  );
}
