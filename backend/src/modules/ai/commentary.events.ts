export type BallCommentaryEvent = {
  ballId: string;
  matchId: string;
  seq: number;
  commentary: string;
};

type CommentaryListener = (event: BallCommentaryEvent) => void;

const commentaryListeners = new Set<CommentaryListener>();

export function subscribeToBallCommentary(
  listener: CommentaryListener,
): () => void {
  commentaryListeners.add(listener);
  return () => commentaryListeners.delete(listener);
}

export function publishBallCommentary(event: BallCommentaryEvent): void {
  for (const listener of commentaryListeners) {
    listener(event);
  }
}
