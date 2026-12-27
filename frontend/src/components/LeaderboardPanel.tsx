import { Medal, Trophy } from "lucide-react";
import type { LeaderboardEntry } from "../types/api";
import { Card, Eyebrow } from "./primitives";

export function LeaderboardPanel({
  entries,
  currentUserId,
  isLoading,
  error,
}: {
  entries: LeaderboardEntry[];
  currentUserId?: string;
  isLoading: boolean;
  error?: string;
}) {
  return (
    <Card className="leaderboard-card">
      <div className="section-heading">
        <div>
          <Eyebrow>FAN LEADERBOARD</Eyebrow>
          <h2>Top of the table</h2>
        </div>
        <span className="icon-bubble trophy-bubble"><Trophy size={17} /></span>
      </div>
      {isLoading ? (
        <div className="leaderboard-skeleton">
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line short" />
        </div>
      ) : error ? (
        <p className="inline-state error-state" role="alert">{error}</p>
      ) : entries.length === 0 ? (
        <div className="empty-state compact-empty">
          <Medal size={19} />
          <span>No settled predictions yet. Make the first call.</span>
        </div>
      ) : (
        <ol className="leaderboard-list" aria-label="Prediction leaderboard">
          {entries.map((entry, index) => (
            <li
              className={`leaderboard-row ${entry.userId === currentUserId ? "leaderboard-you" : ""}`}
              key={entry.userId}
            >
              <span className={`rank rank-${index + 1}`}>{String(index + 1).padStart(2, "0")}</span>
              <span className="leaderboard-avatar" aria-hidden="true">
                {entry.name.trim().slice(0, 1).toUpperCase()}
              </span>
              <span className="leaderboard-name">
                {entry.name}
                {entry.userId === currentUserId && <small>YOU</small>}
              </span>
              <strong className="leaderboard-points">{entry.points}<small>pts</small></strong>
            </li>
          ))}
        </ol>
      )}
      <p className="panel-footnote">Updated after each settled over</p>
    </Card>
  );
}
