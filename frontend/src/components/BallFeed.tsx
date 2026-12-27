import { CircleDot, Sparkles, Trophy } from "lucide-react";
import type { Ball } from "../types/api";
import { Card, Eyebrow } from "./primitives";

function deliveryLabel(ball: Ball): string {
  if (ball.dismissalType) return "WICKET";
  if (ball.extraType) {
    const extraName = ball.extraType.replaceAll("_", " ").toLowerCase();
    return `${extraName} +${ball.extraRuns}`;
  }
  if (ball.batterRuns === 0) return "DOT";
  if (ball.batterRuns === 4) return "FOUR";
  if (ball.batterRuns === 6) return "SIX";
  return `${ball.totalRuns} RUN${ball.totalRuns === 1 ? "" : "S"}`;
}

export function BallFeed({
  balls,
  isLoading,
  error,
}: {
  balls: Ball[];
  isLoading: boolean;
  error?: string;
}) {
  return (
    <Card className="feed-card">
      <div className="section-heading">
        <div>
          <Eyebrow>THE ACTION</Eyebrow>
          <h2>Ball by ball</h2>
        </div>
        <span className="feed-count">{balls.length} recent</span>
      </div>
      {isLoading ? (
        <div className="empty-state"><span className="skeleton skeleton-line" /><span className="skeleton skeleton-line short" /></div>
      ) : error ? (
        <div className="inline-state error-state" role="alert">{error}</div>
      ) : balls.length === 0 ? (
        <div className="empty-state">
          <CircleDot size={20} />
          <strong>No deliveries yet</strong>
          <span>The feed will update when the first ball is bowled.</span>
        </div>
      ) : (
        <ol className="ball-list" aria-label="Deliveries in sequence order" aria-live="polite" aria-relevant="additions text">
          {balls.map((ball) => (
            <li className="ball-row" key={ball.seq}>
              <span className="ball-position">{Math.max(0, ball.overNumber - 1)}.{ball.ballNumber}</span>
              <span className={`ball-outcome ${ball.dismissalType ? "outcome-wicket" : ball.batterRuns >= 4 ? "outcome-boundary" : ""}`}>
                {ball.dismissalType ? <Trophy size={14} /> : null}
                {deliveryLabel(ball)}
              </span>
              <span className="ball-description">
                <strong>{ball.striker.name}</strong>
                <span> to </span>
                <strong>{ball.bowler.name}</strong>
                {ball.dismissalType && (
                  <span className="dismissal-copy">
                    {" "}· {ball.dismissedPlayer?.name ?? "Batter"} {ball.dismissalType.replaceAll("_", " ").toLowerCase()}
                  </span>
                )}
              </span>
              <span className="ball-total">{ball.totalRuns}</span>
              {ball.commentary && (
                <p className="commentary-line">
                  <Sparkles size={13} aria-hidden="true" />
                  <span>{ball.commentary}</span>
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
