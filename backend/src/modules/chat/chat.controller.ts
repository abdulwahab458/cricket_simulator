import type { RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../../utils/http-error.js";
import { chatService, type ChatService } from "./chat.service.js";

const matchIdSchema = z.string().trim().min(1, "Match ID is required");
const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export function createChatController(service: ChatService = chatService) {
  const sendMessage: RequestHandler = async (req, res) => {
    if (!req.user) {
      throw new HttpError("Authentication required", 401);
    }
    const message = await service.sendMessage({
      matchId: matchIdSchema.parse(req.params.id),
      userId: req.user.id,
      text: req.body.text,
    });
    res.status(201).json({ message });
  };

  const getHistory: RequestHandler = async (req, res) => {
    const matchId = matchIdSchema.parse(req.params.id);
    const { limit, offset } = historyQuerySchema.parse(req.query);
    const messages = await service.getHistory({ matchId, limit, offset });
    res.status(200).json({ messages, pagination: { limit, offset } });
  };

  return { sendMessage, getHistory };
}
