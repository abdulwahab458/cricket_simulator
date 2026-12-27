import type { RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../../utils/http-error.js";
import { matchesService, type MatchesService } from "./matches.service.js";

const matchIdSchema = z.string().trim().min(1, "Match ID is required");
const sinceSchema = z
  .string()
  .regex(/^\d+$/, "since must be a non-negative integer")
  .transform(Number)
  .refine(Number.isSafeInteger, "since must be a safe integer");

export function createMatchesController(service: MatchesService = matchesService) {
  const getMatches: RequestHandler = async (_req, res) => {
    const matches = await service.listMatches();
    res.status(200).json({ matches });
  };

  const getMatchBalls: RequestHandler = async (req, res) => {
    const matchId = matchIdSchema.parse(req.params.id);
    const rawSince = req.query.since;
    const since =
      rawSince === undefined ? undefined : sinceSchema.parse(rawSince);
    const balls = await service.getMatchBalls(matchId, since);
    res.status(200).json({ balls });
  };

  const missingMatchId: RequestHandler = (_req, _res, next) => {
    next(new HttpError("Match ID is required", 400));
  };

  return { getMatches, getMatchBalls, missingMatchId };
}

const controller = createMatchesController();

export const getMatches = controller.getMatches;
export const getMatchBalls = controller.getMatchBalls;
export const missingMatchId = controller.missingMatchId;
