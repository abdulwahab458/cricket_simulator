export type LeaderboardEntry = {
  userId: string;
  name: string;
  points: number;
};

export type LeaderboardUpdate = {
  matchId: string;
  leaderboard: LeaderboardEntry[];
};

type LeaderboardListener = (update: LeaderboardUpdate) => void;

const leaderboardListeners = new Set<LeaderboardListener>();

export function subscribeToLeaderboardUpdates(
  listener: LeaderboardListener,
): () => void {
  leaderboardListeners.add(listener);
  return () => leaderboardListeners.delete(listener);
}

export function publishLeaderboardUpdate(update: LeaderboardUpdate): void {
  for (const listener of leaderboardListeners) {
    listener(update);
  }
}
