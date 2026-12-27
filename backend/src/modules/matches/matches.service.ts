import { prisma } from "../../config/database.js";
import { HttpError } from "../../utils/http-error.js";
import { getOvers, getRunRate } from "../simulator/simulation.rules.js";

type MatchDatabase = Pick<typeof prisma, "match">;

export function createMatchesService(database: MatchDatabase = prisma) {
  return {
    async listMatches() {
      const matches = await database.match.findMany({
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
      });

      return matches.map((match) => ({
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
      }));
    },

    async getMatchBalls(matchId: string, since?: number) {
      const match = await database.match.findUnique({
        where: { id: matchId },
        select: {
          balls: {
            where: since === undefined ? undefined : { seq: { gt: since } },
            orderBy: { seq: "asc" },
            select: {
              inningsId: true,
              seq: true,
              overNumber: true,
              ballNumber: true,
              striker: {
                select: {
                  id: true,
                  name: true,
                  role: true,
                  teamId: true,
                },
              },
              nonStriker: {
                select: {
                  id: true,
                  name: true,
                  role: true,
                  teamId: true,
                },
              },
              bowler: {
                select: {
                  id: true,
                  name: true,
                  role: true,
                  teamId: true,
                },
              },
              batterRuns: true,
              extraRuns: true,
              totalRuns: true,
              extraType: true,
              isLegal: true,
              dismissalType: true,
              dismissedPlayer: {
                select: {
                  id: true,
                  name: true,
                  role: true,
                  teamId: true,
                },
              },
              createdAt: true,
            },
          },
        },
      });

      if (!match) {
        throw new HttpError("Match not found", 404);
      }
      return match.balls;
    },
  };
}

export type MatchesService = ReturnType<typeof createMatchesService>;

export const matchesService = createMatchesService();

export const listMatches = matchesService.listMatches;
