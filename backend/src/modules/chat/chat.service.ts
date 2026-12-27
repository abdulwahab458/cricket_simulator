import { prisma } from "../../config/database.js";
import { HttpError } from "../../utils/http-error.js";
import {
  moderateChatMessage,
  ModerationUnavailableError,
} from "./chat-moderation.js";
import { chatRateLimiter, type ChatRateLimiter } from "./chat-rate-limiter.js";
import {
  publishChatMessage,
  type ChatMessageEvent,
} from "./chat.events.js";

type ChatDatabase = Pick<
  typeof prisma,
  "$transaction" | "match" | "chatMessage"
>;

type ChatModerate = typeof moderateChatMessage;
type ChatPublisher = typeof publishChatMessage;

export function createChatService(dependencies?: {
  database?: ChatDatabase;
  moderate?: ChatModerate;
  rateLimiter?: ChatRateLimiter;
  publish?: ChatPublisher;
  now?: () => number;
}) {
  const database = dependencies?.database ?? prisma;
  const moderate = dependencies?.moderate ?? moderateChatMessage;
  const rateLimiter = dependencies?.rateLimiter ?? chatRateLimiter;
  const publish = dependencies?.publish ?? publishChatMessage;
  const now = dependencies?.now ?? Date.now;

  return {
    async sendMessage(input: {
      matchId: string;
      userId: string;
      text: string;
    }): Promise<ChatMessageEvent> {
      const match = await database.match.findUnique({
        where: { id: input.matchId },
        select: { id: true },
      });
      if (!match) {
        throw new HttpError("Match not found", 404);
      }

      const reservationId = rateLimiter.reserve(input.userId, now());
      if (reservationId === null) {
        throw new HttpError("Chat rate limit exceeded", 429);
      }

      let persisted = false;
      try {
        let moderation;
        try {
          moderation = await moderate(input.text);
        } catch (error: unknown) {
          if (!(error instanceof ModerationUnavailableError)) {
            console.error("Chat moderation failed unexpectedly");
          }
          throw new HttpError(
            "Message moderation is temporarily unavailable",
            503,
          );
        }
        if (!moderation.approved) {
          throw new HttpError("Message was rejected by moderation", 422);
        }

        const saved = await database.$transaction((transaction) =>
          transaction.chatMessage.create({
            data: {
              matchId: input.matchId,
              userId: input.userId,
              text: input.text,
              moderationStatus: "APPROVED",
              moderationReason: null,
            },
            select: {
              id: true,
              matchId: true,
              userId: true,
              text: true,
              createdAt: true,
              moderationStatus: true,
              user: { select: { name: true } },
            },
          }),
        );
        const message: ChatMessageEvent = {
          id: saved.id,
          matchId: saved.matchId,
          userId: saved.userId,
          senderName: saved.user.name,
          text: saved.text,
          createdAt: saved.createdAt.toISOString(),
          moderationStatus: "APPROVED",
        };
        rateLimiter.commit(input.userId, reservationId, now());
        persisted = true;
        publish(message);
        return message;
      } finally {
        if (!persisted) {
          rateLimiter.release(input.userId, reservationId);
        }
      }
    },

    async getHistory(input: {
      matchId: string;
      limit: number;
      offset: number;
    }): Promise<ChatMessageEvent[]> {
      const match = await database.match.findUnique({
        where: { id: input.matchId },
        select: { id: true },
      });
      if (!match) {
        throw new HttpError("Match not found", 404);
      }

      const saved = await database.chatMessage.findMany({
        where: { matchId: input.matchId, moderationStatus: "APPROVED" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: input.offset,
        take: input.limit,
        select: {
          id: true,
          matchId: true,
          userId: true,
          text: true,
          createdAt: true,
          moderationStatus: true,
          user: { select: { name: true } },
        },
      });
      return saved.map((message) => ({
        id: message.id,
        matchId: message.matchId,
        userId: message.userId,
        senderName: message.user.name,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
        moderationStatus: "APPROVED",
      }));
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;

export const chatService = createChatService();
