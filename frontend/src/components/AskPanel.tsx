import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowUpRight, LoaderCircle, Sparkles } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { getApiErrorMessage } from "../lib/api-client";
import { useAskMutation } from "../hooks/useMatchData";
import { Button, Card, Eyebrow, ErrorMessage } from "./primitives";

const askSchema = z.object({
  question: z.string().trim().min(1, "Ask a question about this match.").max(500),
});
type AskValues = z.infer<typeof askSchema>;

export function AskPanel({ matchId }: { matchId: string }) {
  const ask = useAskMutation(matchId);
  const [answer, setAnswer] = useState("");
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<AskValues>({
    resolver: zodResolver(askSchema),
    defaultValues: { question: "" },
  });

  const onSubmit = handleSubmit(({ question }) => {
    setServerError("");
    setAnswer("");
    ask.mutate(question, {
      onSuccess: (response) => {
        setAnswer(response);
        reset({ question });
      },
      onError: (error: unknown) => {
        setServerError(getApiErrorMessage(
          error,
          "Ask the Match is temporarily unavailable.",
        ));
      },
    });
  });

  return (
    <Card className="ask-card">
      <div className="section-heading">
        <div>
          <Eyebrow>GROUNDED IN THE SCORECARD</Eyebrow>
          <h2>Ask the match</h2>
        </div>
        <span className="icon-bubble ask-bubble"><Sparkles size={17} /></span>
      </div>
      <p className="section-subcopy">Quick answers from what’s actually happened on the field.</p>
      <form className="ask-form" onSubmit={(event) => void onSubmit(event)} noValidate>
        <label className="sr-only" htmlFor="match-question">Ask a question about this match</label>
        <input
          id="match-question"
          className="text-input"
          placeholder="Who is the top scorer?"
          maxLength={500}
          aria-invalid={Boolean(errors.question)}
          aria-describedby={errors.question ? "ask-error" : undefined}
          {...register("question")}
        />
        {errors.question && <span id="ask-error" className="field-error">{errors.question.message}</span>}
        {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
        <Button type="submit" disabled={ask.isPending} className="ask-submit">
          {ask.isPending ? <LoaderCircle className="spin" size={16} /> : <ArrowUpRight size={16} />}
          {ask.isPending ? "Checking the scorecard…" : "Ask"}
        </Button>
      </form>
      {answer && (
        <div className="answer-box" role="status" aria-live="polite">
          <Sparkles size={15} aria-hidden="true" />
          <p>{answer}</p>
        </div>
      )}
      <div className="ask-suggestions">
        <span>Try</span>
        <button type="button" onClick={() => setValue("question", "What is the current score?", { shouldValidate: true })}>Current score</button>
        <button type="button" onClick={() => setValue("question", "Who is the top scorer?", { shouldValidate: true })}>Top scorer</button>
      </div>
    </Card>
  );
}
