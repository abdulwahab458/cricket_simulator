import { Router } from "express";
import { createMatchesController } from "./matches.controller.js";
import { matchesService, type MatchesService } from "./matches.service.js";

export function createMatchesRouter(service: MatchesService = matchesService) {
  const router = Router();
  const { getMatches, getMatchBalls, missingMatchId } =
    createMatchesController(service);

  router.get("/", getMatches);
  router.get("/balls", missingMatchId);
  router.get(/^\/{2}balls\/?$/, missingMatchId);
  router.get("/:id/balls", getMatchBalls);

  return router;
}

export default createMatchesRouter();
