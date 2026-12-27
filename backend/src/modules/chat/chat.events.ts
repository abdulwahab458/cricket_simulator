export type ChatMessageEvent = {
  id: string;
  matchId: string;
  userId: string;
  senderName: string;
  text: string;
  createdAt: string;
  moderationStatus: "APPROVED";
};

type ChatMessageListener = (message: ChatMessageEvent) => void;

const chatMessageListeners = new Set<ChatMessageListener>();

export function subscribeToChatMessages(
  listener: ChatMessageListener,
): () => void {
  chatMessageListeners.add(listener);
  return () => chatMessageListeners.delete(listener);
}

export function publishChatMessage(message: ChatMessageEvent): void {
  for (const listener of chatMessageListeners) {
    listener(message);
  }
}
