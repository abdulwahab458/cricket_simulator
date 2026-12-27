import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CircleAlert, RefreshCw } from "lucide-react";
import { useCallback, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { AskPanel } from "../components/AskPanel";
import { BallFeed } from "../components/BallFeed";
import { ChatPanel } from "../components/ChatPanel";
import { ConnectionBadge } from "../components/ConnectionBadge";
import { LeaderboardPanel } from "../components/LeaderboardPanel";
import { PredictionPanel } from "../components/PredictionPanel";
import { Scoreboard } from "../components/Scoreboard";
import { Button } from "../components/primitives";
import { useAuth } from "../context/AuthContext";
import { useMatchSocket } from "../hooks/useMatchSocket";
import {
  matchKeys,
  useBallHistoryQuery,
  useChatHistoryQuery,
  useLeaderboardQuery,
  useMatchesQuery,
} from "../hooks/useMatchData";
import { applyBallEvent, applyCommentary, mergeChatMessages, LIVE_FEED_LIMIT } from "../lib/live-data";
import { getApiErrorMessage } from "../lib/api-client";
import type { Ball, BallEvent, ChatMessage, LeaderboardResponse, Match } from "../types/api";

function chooseMatch(matches: Match[] | undefined): Match | undefined {
  return matches?.find((match) => match.id === "demo") ?? matches?.[0];
}

export function MatchPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const matches = useMatchesQuery();
  const match = chooseMatch(matches.data);
  const since = match
    ? Math.max(0, match.nextSeq - LIVE_FEED_LIMIT - 1)
    : 0;
  const ballsQuery = useBallHistoryQuery(match?.id ?? "demo", since, Boolean(match));
  const leaderboardQuery = useLeaderboardQuery(match?.id ?? "demo", Boolean(match));
  useChatHistoryQuery(match?.id ?? "demo", Boolean(match));
  const pendingCommentary = useRef(new Map<number, string>());

  const balls = ballsQuery.data ?? [];
  const latestSequence = balls.at(-1)?.seq ?? 0;
  const innings = match?.innings.find((entry) => entry.status === "IN_PROGRESS");
  const inningsBalls = innings
    ? balls.filter((ball) => ball.inningsId === innings.id)
    : [];
  const latestBall = inningsBalls.at(-1);

  const handleBall = useCallback((event: BallEvent) => {
    queryClient.setQueryData<Ball[]>(matchKeys.balls(event.matchId), (current = []) => {
      const next = applyBallEvent(current, event, event.matchId);
      const lateCommentary = pendingCommentary.current.get(event.seq);
      if (!lateCommentary) return next;
      pendingCommentary.current.delete(event.seq);
      return applyCommentary(next, event.seq, lateCommentary);
    });
    void queryClient.invalidateQueries({ queryKey: matchKeys.all });
  }, [queryClient]);

  const handleCommentary = useCallback(
    (event: { matchId: string; seq: number; commentary: string }) => {
      const existing = queryClient.getQueryData<Ball[]>(matchKeys.balls(event.matchId)) ?? [];
      if (!existing.some((ball) => ball.seq === event.seq)) {
        pendingCommentary.current.set(event.seq, event.commentary);
        return;
      }
      queryClient.setQueryData<Ball[]>(matchKeys.balls(event.matchId), (current = []) =>
        applyCommentary(current, event.seq, event.commentary));
    },
    [queryClient],
  );

  const handleLeaderboard = useCallback(
    (event: LeaderboardResponse) => {
      queryClient.setQueryData(matchKeys.leaderboard(event.matchId), event);
    },
    [queryClient],
  );

  const handleChatMessage = useCallback(
    (event: ChatMessage) => {
      queryClient.setQueryData<ChatMessage[]>(matchKeys.chat(event.matchId), (current = []) =>
        mergeChatMessages(current, [event]),
      );
    },
    [queryClient],
  );

  const handleReconnect = useCallback(() => {
    if (!match) return;
    void queryClient.invalidateQueries({ queryKey: matchKeys.all });
    void queryClient.invalidateQueries({ queryKey: matchKeys.chat(match.id) });
    void queryClient.invalidateQueries({ queryKey: matchKeys.leaderboard(match.id) });
  }, [match, queryClient]);

  const socketHandlers = useMemo(
    () => ({
      onBall: handleBall,
      onCommentary: handleCommentary,
      onLeaderboard: handleLeaderboard,
      onChatMessage: handleChatMessage,
      onReconnect: handleReconnect,
    }),
    [handleBall, handleCommentary, handleLeaderboard, handleChatMessage, handleReconnect],
  );
  const connection = useMatchSocket(match?.id, latestSequence, Boolean(match && ballsQuery.data), socketHandlers);

  const leaderboard = leaderboardQuery.data?.leaderboard ?? [];

  if (matches.isLoading) {
    return (
      <main className="page-wrap">
        <div className="loading-hero"><span className="skeleton skeleton-line short" /><span className="skeleton skeleton-score" /></div>
        <div className="loading-grid"><span className="skeleton skeleton-card" /><span className="skeleton skeleton-card" /></div>
      </main>
    );
  }

  if (matches.isError) {
    return (
      <main className="page-wrap state-page">
        <CircleAlert size={28} />
        <h1>We couldn’t reach the scorecard.</h1>
        <p>{getApiErrorMessage(matches.error, "The match server is temporarily unavailable.")}</p>
        <Button variant="secondary" onClick={() => void matches.refetch()}>
          <RefreshCw size={15} /> Try again
        </Button>
      </main>
    );
  }

  if (!match) {
    return (
      <main className="page-wrap state-page">
        <span className="empty-ball">K</span>
        <p className="eyebrow">NO MATCH AVAILABLE</p>
        <h1>The pitch is quiet for now.</h1>
        <p>There isn’t a match to follow yet. Check back when the next fixture is live.</p>
        <Button variant="secondary" onClick={() => void matches.refetch()}>
          <RefreshCw size={15} /> Refresh matches
        </Button>
      </main>
    );
  }

  return (
    <main className="page-wrap match-page">
      <div className="match-page-top">
        <div>
          <p className="eyebrow">YOUR FRONT-ROW SEAT</p>
          <h1>Match centre</h1>
        </div>
        <div className="match-top-actions">
          <ConnectionBadge status={connection} />
          <span className="top-match-label">DEMO MATCH · {match.format}</span>
        </div>
      </div>

      <Scoreboard match={match} latestBall={latestBall} />

      <div className="match-columns">
        <div className="main-column">
          <BallFeed
            balls={balls}
            isLoading={ballsQuery.isLoading}
            error={ballsQuery.isError
              ? getApiErrorMessage(ballsQuery.error, "The delivery feed could not be loaded.")
              : undefined}
          />
          <AskPanel matchId={match.id} />
        </div>
        <aside className="side-column" aria-label="Match predictions, fan chat, and leaderboard">
          <PredictionPanel
            match={match}
            innings={innings}
            latestBall={latestBall}
            leaderboard={leaderboard}
          />
          <ChatPanel matchId={match.id} />
          <LeaderboardPanel
            entries={leaderboard}
            currentUserId={user?.id}
            isLoading={leaderboardQuery.isLoading}
            error={leaderboardQuery.isError
              ? getApiErrorMessage(leaderboardQuery.error, "The leaderboard could not be loaded.")
              : undefined}
          />
          {user?.role === "ADMIN" && (
            <Link to="/admin" className="admin-shortcut">
              Manage simulation <ArrowRight size={14} />
            </Link>
          )}
        </aside>
      </div>
      <p className="page-footnote">
        Live score and official totals come from the match server. <span>·</span> Stay for every ball.
      </p>
    </main>
  );
}
