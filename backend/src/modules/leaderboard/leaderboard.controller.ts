import type { RequestHandler } from "express";
import { z } from "zod";
import {
  leaderboardService,
  type LeaderboardService,
} from "./leaderboard.service.js";

const matchIdSchema = z.string().trim().min(1, "Match ID is required");

export function createLeaderboardController(
  service: LeaderboardService = leaderboardService,
) {
  const getLeaderboard: RequestHandler = async (req, res) => {
    const paramId = req.params.id;
    const matchId = matchIdSchema.parse(
      Array.isArray(paramId) ? paramId[0] : paramId,
    );
    const leaderboard = await service.getLeaderboard(matchId);
    res.status(200).json({ matchId, leaderboard });
  };

  return { getLeaderboard };
}
