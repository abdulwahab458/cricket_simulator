import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { createPredictionsController } from "./predictions.controller.js";
import {
  predictionsService,
  type PredictionsService,
} from "./predictions.service.js";

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(["ZERO_TO_FIVE", "SIX_TO_TEN", "ELEVEN_PLUS"]),
});

export function createPredictionsRouter(
  service: PredictionsService = predictionsService,
) {
  const router = Router();
  const { submitPrediction } = createPredictionsController(service);

  router.post(
    "/:id/predictions",
    authenticate,
    authorize("FAN"),
    validateBody(predictionSchema),
    submitPrediction,
  );

  return router;
}

export default createPredictionsRouter();
