export type BallEvent = {
  type: "ball";
  seq: number;
  matchId: string;
  ball: {
    inningsId: string;
    seq: number;
    overNumber: number;
    ballNumber: number;
    striker: unknown;
    nonStriker: unknown;
    bowler: unknown;
    batterRuns: number;
    extraRuns: number;
    totalRuns: number;
    extraType: string | null;
    isLegal: boolean;
    dismissalType: string | null;
    dismissedPlayer: unknown;
    createdAt: string;
  };
};

type BallListener = (event: BallEvent) => void;

const ballListeners = new Set<BallListener>();

export function subscribeToPersistedBalls(listener: BallListener): () => void {
  ballListeners.add(listener);
  return () => ballListeners.delete(listener);
}

export function publishPersistedBall(event: BallEvent): void {
  for (const listener of ballListeners) {
    listener(event);
  }
}
