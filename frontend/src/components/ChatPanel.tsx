import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle, MessageCircle, Send } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../lib/api-client";
import { useChatHistoryQuery, useSendChatMutation } from "../hooks/useMatchData";
import { formatTimestamp } from "../lib/live-data";
import { Button, Card, Eyebrow, ErrorMessage } from "./primitives";

const chatSchema = z.object({
  text: z.string().trim().min(1, "Write a message first.").max(500, "Keep it under 500 characters."),
});
type ChatValues = z.infer<typeof chatSchema>;

export function ChatPanel({ matchId }: { matchId: string }) {
  const { user } = useAuth();
  const history = useChatHistoryQuery(matchId, true);
  const sendMessage = useSendChatMutation(matchId);
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ChatValues>({
    resolver: zodResolver(chatSchema),
    defaultValues: { text: "" },
  });
  const text = watch("text") ?? "";

  const onSubmit = handleSubmit(({ text: cleanText }) => {
    setServerError("");
    sendMessage.mutate(cleanText, {
      onSuccess: () => reset(),
      onError: (error: unknown) => {
        setServerError(getApiErrorMessage(
          error,
          "Your message could not be sent. Please try again.",
        ));
      },
    });
  });

  return (
    <Card className="chat-card">
      <div className="section-heading">
        <div>
          <Eyebrow>FROM THE STANDS</Eyebrow>
          <h2>Fan chat</h2>
        </div>
        <span className="icon-bubble chat-bubble"><MessageCircle size={17} /></span>
      </div>
      <p className="section-subcopy">Keep it about the cricket. Every message is moderated.</p>
      {history.isLoading ? (
        <div className="empty-state chat-empty"><span className="skeleton skeleton-line" /></div>
      ) : history.isError ? (
        <p className="inline-state error-state" role="alert">
          {getApiErrorMessage(history.error, "Chat history is temporarily unavailable.")}
        </p>
      ) : (
        <div className="chat-message-list" aria-label="Approved fan messages" aria-live="polite" aria-relevant="additions">
          {history.data?.length ? history.data.map((message) => (
            <article className={`chat-message ${message.userId === user?.id ? "chat-message-own" : ""}`} key={message.id}>
              <span className="chat-avatar" aria-hidden="true">{message.senderName.slice(0, 1).toUpperCase()}</span>
              <div className="chat-message-content">
                <div className="chat-message-meta">
                  <strong>{message.senderName}</strong>
                  <time dateTime={message.createdAt}>{formatTimestamp(message.createdAt)}</time>
                </div>
                <p>{message.text}</p>
              </div>
            </article>
          )) : (
            <div className="empty-state chat-empty">
              <MessageCircle size={19} />
              <span>No messages yet. Start the conversation.</span>
            </div>
          )}
        </div>
      )}
      {user?.role === "FAN" ? (
        <form className="chat-form" onSubmit={(event) => void onSubmit(event)} noValidate>
          <label className="sr-only" htmlFor="fan-chat-message">Write a fan chat message</label>
          <div className="chat-input-wrap">
            <textarea
              id="fan-chat-message"
              className="chat-input"
              rows={2}
              maxLength={500}
              placeholder="Share your match-day take…"
              aria-invalid={Boolean(errors.text)}
              aria-describedby={errors.text ? "chat-error" : "chat-counter"}
              {...register("text")}
            />
            <span id="chat-counter" className="char-count">{text.length}/500</span>
          </div>
          {errors.text && <span id="chat-error" className="field-error">{errors.text.message}</span>}
          {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
          <div className="chat-submit-row">
            <span className="chat-limit-note">5 messages / 10 seconds</span>
            <Button type="submit" disabled={sendMessage.isPending} className="send-button">
              {sendMessage.isPending ? <LoaderCircle className="spin" size={16} /> : <Send size={15} />}
              Send
            </Button>
          </div>
        </form>
      ) : user?.role === "ADMIN" ? (
        <div className="sign-in-prompt sign-in-prompt-inline">
          <p>Chat is available to FAN accounts.</p>
        </div>
      ) : (
        <div className="sign-in-prompt sign-in-prompt-inline">
          <p>Join in with a FAN account.</p>
          <Link to="/login">Sign in to chat <span aria-hidden="true">→</span></Link>
        </div>
      )}
    </Card>
  );
}
