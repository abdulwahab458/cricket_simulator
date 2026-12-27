import { Activity, ArrowUpRight, Target } from "lucide-react";
import type { Ball, Match } from "../types/api";

export function Scoreboard({
  match,
  latestBall,
}: {
  match: Match;
  latestBall?: Ball;
}) {
  const innings = match.innings.find((item) => item.status === "IN_PROGRESS");
  const battingTeam = innings?.battingTeam;
  const bowlingTeam = innings?.bowlingTeam;
  const simulationRunning = match.simulationStatus === "RUNNING";

  return (
    <section className="scoreboard-card" aria-label="Live match scoreboard">
      <div className="scoreboard-topline">
        <div className="match-meta">
          <span className="format-pill">{match.format}</span>
          <span>{match.name}</span>
          <span className="meta-divider">/</span>
          <span>Cycle {match.currentCycleNumber}</span>
        </div>
        <span className={`live-state ${simulationRunning ? "is-running" : ""}`}>
          <span className="status-dot" />
          {simulationRunning ? "LIVE" : match.simulationStatus}
        </span>
      </div>

      <div className="scoreboard-main">
        <div className="score-team-block">
          <div className="score-team-logo">{match.homeTeam.shortName.slice(0, 2)}</div>
          <div>
            <p className="score-team-name">{match.homeTeam.name}</p>
            <p className="score-team-short">{match.homeTeam.shortName}</p>
          </div>
        </div>
        <div className="score-center">
          {innings ? (
            <>
              <p className="innings-caption">
                {battingTeam?.shortName} batting <span>·</span> Innings {innings.inningsNumber}
              </p>
              <div className="score-number" aria-label={`${innings.totalRuns} runs for ${innings.wickets} wickets`}>
                <span key={`${innings.id}-${innings.totalRuns}-${innings.wickets}`} className="score-value">
                  {innings.totalRuns}
                </span>
                <span className="score-slash">/</span>
                <span className="wicket-value">{innings.wickets}</span>
              </div>
              <p className="score-overs">
                {innings.overs} <span>overs</span>
                <span className="score-dot">·</span>
                <span className="rr-label">RR</span> {innings.runRate.toFixed(2)}
              </p>
            </>
          ) : (
            <div className="score-waiting">
              <Activity size={18} />
              <span>Waiting for the next innings</span>
            </div>
          )}
        </div>
        <div className="score-team-block score-team-away">
          <div className="score-team-logo away-logo">{match.awayTeam.shortName.slice(0, 2)}</div>
          <div>
            <p className="score-team-name">{match.awayTeam.name}</p>
            <p className="score-team-short">{match.awayTeam.shortName}</p>
          </div>
        </div>
      </div>

      {innings && (
        <>
          <div className="score-divider" />
          <div className="scoreboard-details">
            <div className="detail-cell">
              <span className="detail-icon"><Target size={15} /></span>
              <div><span className="detail-label">Batting</span><strong>{battingTeam?.name}</strong></div>
            </div>
            <div className="detail-cell">
              <span className="detail-icon"><ArrowUpRight size={15} /></span>
              <div><span className="detail-label">Bowling</span><strong>{bowlingTeam?.name}</strong></div>
            </div>
            <div className="detail-cell">
              <div><span className="detail-label">Extras</span><strong>{innings.extras}</strong></div>
            </div>
            {innings.targetRuns !== null && (
              <div className="detail-cell">
                <div><span className="detail-label">Target</span><strong>{innings.targetRuns}</strong></div>
              </div>
            )}
          </div>
          {latestBall && innings.legalBalls > 0 && (
            <div className="players-strip">
              <div>
                <span className="detail-label">Latest delivery batters</span>
                <strong>{latestBall.striker.name} <span>·</span> {latestBall.nonStriker.name}</strong>
              </div>
              <div className="bowler-line">
                <span className="detail-label">Bowler</span>
                <strong>{latestBall.bowler.name}</strong>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
