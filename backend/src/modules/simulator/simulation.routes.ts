import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { simulate } from "./simulation.controller.js";

const router = Router();

const simulateSchema = z.object({
  action: z.enum(["START", "PAUSE", "RESUME", "RESTART"]),
});

router.post(
  "/:id/simulate",
  authenticate,
  authorize("ADMIN"),
  validateBody(simulateSchema),
  simulate,
);

export default router;
