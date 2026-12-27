import { prisma } from "../../config/database.js";
import { HttpError } from "../../utils/http-error.js";
import {
  publishLeaderboardUpdate,
  type LeaderboardEntry,
} from "./leaderboard.events.js";

export function createLeaderboardService(database: typeof prisma = prisma) {
  return {
    async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
      const match = await database.match.findUnique({
        where: { id: matchId },
        select: { id: true },
      });
      if (!match) {
        throw new HttpError("Match not found", 404);
      }

      const totals = await database.prediction.groupBy({
        by: ["userId"],
        where: { matchId, status: "SETTLED" },
        _sum: { pointsAwarded: true },
      });
      const users = await database.user.findMany({
        where: { id: { in: totals.map((entry) => entry.userId) } },
        select: { id: true, name: true },
      });
      const names = new Map(users.map((user) => [user.id, user.name]));

      return totals
        .map((entry) => {
          const name = names.get(entry.userId);
          if (!name) {
            throw new Error(`Leaderboard user ${entry.userId} was not found.`);
          }
          return {
            userId: entry.userId,
            name,
            points: entry._sum.pointsAwarded ?? 0,
          };
        })
        .sort(
          (left, right) =>
            right.points - left.points ||
            left.userId.localeCompare(right.userId),
        );
    },

    async refreshAndPublish(matchId: string): Promise<void> {
      const leaderboard = await this.getLeaderboard(matchId);
      publishLeaderboardUpdate({ matchId, leaderboard });
    },
  };
}

export type LeaderboardService = ReturnType<typeof createLeaderboardService>;

export const leaderboardService = createLeaderboardService();
