import type { Ball, BallEvent, ChatMessage, Innings } from "../types/api";

export const LIVE_FEED_LIMIT = 80;

export function mergeBallFeed(current: Ball[], incoming: Ball): Ball[] {
  const bySequence = new Map(current.map((ball) => [ball.seq, ball]));
  const existing = bySequence.get(incoming.seq);
  bySequence.set(incoming.seq, {
    ...existing,
    ...incoming,
    commentary: existing?.commentary ?? incoming.commentary,
  });
  return [...bySequence.values()]
    .sort((left, right) => left.seq - right.seq)
    .slice(-LIVE_FEED_LIMIT);
}

export function applyBallEvent(
  current: Ball[],
  event: BallEvent,
  expectedMatchId: string,
): Ball[] {
  if (event.type !== "ball" || event.matchId !== expectedMatchId) return current;
  return mergeBallFeed(current, event.ball);
}

export function applyCommentary(
  current: Ball[],
  seq: number,
  commentary: string,
): Ball[] {
  const exists = current.some((ball) => ball.seq === seq);
  if (!exists) return current;
  return current.map((ball) =>
    ball.seq === seq ? { ...ball, commentary } : ball,
  );
}

export function mergeChatMessages(
  current: ChatMessage[],
  incoming: Array<
    ChatMessage |
    (Omit<ChatMessage, "moderationStatus"> & {
      moderationStatus: "PENDING" | "BLOCKED";
    })
  >,
): ChatMessage[] {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    if (message.moderationStatus === "APPROVED") {
      messages.set(message.id, message);
    }
  }
  return [...messages.values()].sort(
    (left, right) =>
      new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime() ||
      left.id.localeCompare(right.id),
  );
}

export function formatOvers(overs: string): string {
  return overs;
}

export function getNextPredictionOver(
  innings: Innings | undefined,
  latestBall: Ball | undefined,
): number {
  if (!innings) return 0;
  if (innings.legalBalls === 0) return latestBall ? latestBall.overNumber + 1 : 1;

  const nextFromLegalBalls = Math.floor((innings.legalBalls - 1) / 6) + 2;
  const nextFromLastDelivery = (latestBall?.overNumber ?? 0) + 1;
  return Math.max(nextFromLegalBalls, nextFromLastDelivery);
}

export function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}
