import type { RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../../utils/http-error.js";
import {
  predictionsService,
  type PredictionsService,
} from "./predictions.service.js";

const matchIdSchema = z.string().trim().min(1, "Match ID is required");

export function createPredictionsController(
  service: PredictionsService = predictionsService,
) {
  const submitPrediction: RequestHandler = async (req, res) => {
    if (!req.user) {
      throw new HttpError("Authentication required", 401);
    }
    const matchId = matchIdSchema.parse(req.params.id);
    const { innings, over, bucket } = req.body as {
      innings: number;
      over: number;
      bucket: "ZERO_TO_FIVE" | "SIX_TO_TEN" | "ELEVEN_PLUS";
    };
    const prediction = await service.submitPrediction({
      matchId,
      userId: req.user.id,
      inningsNumber: innings,
      overNumber: over,
      bucket,
    });
    res.status(201).json({ prediction });
  };

  return { submitPrediction };
}
