import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { createChatController } from "./chat.controller.js";
import { chatService, type ChatService } from "./chat.service.js";

const sendMessageSchema = z.object({
  text: z.string().trim().min(1).max(500),
});

export function createChatRouter(service: ChatService = chatService) {
  const router = Router();
  const { sendMessage, getHistory } = createChatController(service);

  router.get("/:id/chat", getHistory);
  router.post(
    "/:id/chat",
    authenticate,
    authorize("FAN"),
    validateBody(sendMessageSchema),
    sendMessage,
  );

  return router;
}

export default createChatRouter();
