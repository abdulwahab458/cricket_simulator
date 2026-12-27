import { zodResolver } from "@hookform/resolvers/zod";
import { Check, LoaderCircle, Sparkles, Target } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getApiErrorMessage } from "../lib/api-client";
import { usePredictionMutation } from "../hooks/useMatchData";
import type { Ball, Innings, LeaderboardEntry, Match, Prediction, PredictionBucket } from "../types/api";
import { Button, Card, Eyebrow, ErrorMessage } from "./primitives";
import { getNextPredictionOver } from "../lib/live-data";

const predictionSchema = z.object({
  bucket: z.enum(["ZERO_TO_FIVE", "SIX_TO_TEN", "ELEVEN_PLUS"]),
});
type PredictionValues = z.infer<typeof predictionSchema>;

const choices: Array<{ value: PredictionBucket; label: string; range: string }> = [
  { value: "ZERO_TO_FIVE", label: "Quiet over", range: "0–5 runs" },
  { value: "SIX_TO_TEN", label: "A good one", range: "6–10 runs" },
  { value: "ELEVEN_PLUS", label: "Big over", range: "11+ runs" },
];

function storageKey(userId: string, innings: Innings, over: number) {
  return `krikbuzz-prediction:${userId}:${innings.id}:${over}`;
}

export function PredictionPanel({
  match,
  innings,
  latestBall,
  leaderboard,
}: {
  match: Match;
  innings?: Innings;
  latestBall?: Ball;
  leaderboard: LeaderboardEntry[];
}) {
  const { user } = useAuth();
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [message, setMessage] = useState("");
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<PredictionValues>({
    resolver: zodResolver(predictionSchema),
    defaultValues: { bucket: "ZERO_TO_FIVE" },
  });
  const selectedBucket = watch("bucket");
  const submitPrediction = usePredictionMutation(match.id);
  const nextOver = getNextPredictionOver(innings, latestBall);
  const localKey = useMemo(
    () => user && innings ? storageKey(user.id, innings, nextOver) : null,
    [user, innings, nextOver],
  );
  const savedChoice = user ? leaderboard.find((entry) => entry.userId === user.id) : undefined;

  useEffect(() => {
    if (!localKey) {
      setPrediction(null);
      return;
    }
    try {
      const stored = window.localStorage.getItem(localKey);
      setPrediction(stored ? JSON.parse(stored) as Prediction : null);
    } catch {
      window.localStorage.removeItem(localKey);
      setPrediction(null);
    }
  }, [localKey]);

  const onSubmit = handleSubmit(({ bucket }) => {
    setServerError("");
    setMessage("");
    submitPrediction.mutate({
        innings: innings?.inningsNumber ?? 0,
        over: nextOver,
        bucket,
    }, {
      onSuccess: (saved) => {
        if (localKey) window.localStorage.setItem(localKey, JSON.stringify(saved));
        setPrediction(saved);
        setServerError("");
        setMessage(`Your call is in for over ${nextOver}. The backend will settle it when the over closes.`);
      },
      onError: (error: unknown) => {
        setServerError(getApiErrorMessage(error, "Your prediction could not be submitted."));
        setMessage("");
      },
    });
  });

  return (
    <Card className="prediction-card">
      <div className="section-heading">
        <div>
          <Eyebrow>MAKE YOUR CALL</Eyebrow>
          <h2>Predict the over</h2>
        </div>
        <div className="prediction-heading-trailing">
          {savedChoice && user?.role === "FAN" && (
            <span className="prediction-total" aria-label={`Your total is ${savedChoice.points} points`}>
              {savedChoice.points}<small>pts</small>
            </span>
          )}
          <span className="icon-bubble"><Target size={17} /></span>
        </div>
      </div>
      {innings ? (
        <>
          <div className="prediction-over">
            <span className="over-number">0{nextOver}</span>
            <div><span>UP NEXT</span><strong>Over {nextOver} · Innings {innings.inningsNumber}</strong></div>
          </div>
          {user?.role === "FAN" ? (
            prediction ? (
              <div className="prediction-locked" role="status">
                <Check size={18} />
                <div>
                  <strong>Your prediction is locked</strong>
                  <span>{choices.find((choice) => choice.value === prediction.bucket)?.range} · waiting for settlement</span>
                  {savedChoice && <span className="prediction-points">Your leaderboard total: {savedChoice.points} pts</span>}
                </div>
              </div>
            ) : nextOver > 20 ? (
              <p className="inline-state">No more prediction windows are available this innings.</p>
            ) : (
              <form className="prediction-form" onSubmit={(event) => void onSubmit(event)} noValidate>
                <div className="choice-grid" role="radiogroup" aria-label="Choose the total runs in the over">
                  {choices.map((choice) => (
                    <label
                      className={`choice-card ${selectedBucket === choice.value ? "choice-selected" : ""}`}
                      key={choice.value}
                    >
                      <input
                        type="radio"
                        value={choice.value}
                        aria-label={`${choice.label}, ${choice.range}`}
                        {...register("bucket")}
                        onChange={() => setValue("bucket", choice.value, { shouldValidate: true })}
                      />
                      <span className="choice-mark" />
                      <strong>{choice.range}</strong>
                      <span>{choice.label}</span>
                    </label>
                  ))}
                </div>
                {errors.bucket && <ErrorMessage>{errors.bucket.message}</ErrorMessage>}
                {serverError && <ErrorMessage>{serverError}</ErrorMessage>}
                {message && <p className="success-message" role="status">{message}</p>}
                <Button type="submit" disabled={submitPrediction.isPending} className="full-width-button">
                  {submitPrediction.isPending ? <LoaderCircle className="spin" size={17} /> : <Sparkles size={16} />}
                  {submitPrediction.isPending ? "Locking your call…" : "Lock in prediction"}
                </Button>
              </form>
            )
          ) : user?.role === "ADMIN" ? (
            <div className="sign-in-prompt">
              <p>Predictions are a FAN feature.</p>
              <span>Switch to a fan account to make a call.</span>
            </div>
          ) : (
            <div className="sign-in-prompt">
              <p>Make your call before the first ball.</p>
              <Link to="/login">Sign in to predict <span aria-hidden="true">→</span></Link>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state compact-empty">
          <span>Predictions open when an innings begins.</span>
        </div>
      )}
      <p className="prediction-footnote">10 pts exact · 3 pts adjacent · settled by the match server</p>
    </Card>
  );
}
