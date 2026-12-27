import { Router } from "express";
import { createLeaderboardController } from "./leaderboard.controller.js";
import {
  leaderboardService,
  type LeaderboardService,
} from "./leaderboard.service.js";

export function createLeaderboardRouter(
  service: LeaderboardService = leaderboardService,
) {
  const router = Router();
  const { getLeaderboard } = createLeaderboardController(service);
  router.get("/:id/leaderboard", getLeaderboard);
  return router;
}

export default createLeaderboardRouter();
