import { Router } from "express";
import { validateBody } from "../../middleware/validate.js";
import {
  askQuestionSchema,
  createAskController,
} from "./ask.controller.js";
import { askService, type AskService } from "./ask.service.js";

export function createAskRouter(service: AskService = askService) {
  const router = Router();
  const { askMatch } = createAskController(service);
  router.post("/:id/ask", validateBody(askQuestionSchema), askMatch);
  return router;
}

export default createAskRouter();
