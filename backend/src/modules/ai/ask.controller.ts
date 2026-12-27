import type { RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../../utils/http-error.js";
import { askService, type AskService } from "./ask.service.js";

const matchIdSchema = z.string().trim().min(1, "Match ID is required");
export const askQuestionSchema = z.object({
  question: z.string().trim().min(1).max(500),
});

export function createAskController(service: AskService = askService) {
  const askMatch: RequestHandler = async (req, res) => {
    const matchId = matchIdSchema.parse(req.params.id);
    const { question } = req.body as z.infer<typeof askQuestionSchema>;
    const answer = await service.answerQuestion(matchId, question);
    res.status(200).json({ answer });
  };
  return { askMatch };
}
