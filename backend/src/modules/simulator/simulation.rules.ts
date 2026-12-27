import type {
  DismissalType,
  ExtraType,
} from "../../generated/prisma/client.js";
import { HttpError } from "../../utils/http-error.js";

export type SimulationAction = "START" | "PAUSE" | "RESUME" | "RESTART";
type SimulationState = "RUNNING" | "PAUSED" | "STOPPED";

export const OUTCOME_WEIGHTS = {
  DOT: 35,
  SINGLE: 28,
  DOUBLE: 8,
  TRIPLE: 1,
  FOUR: 12,
  SIX: 5,
  WICKET: 5,
  WIDE: 3,
  NO_BALL: 1,
  BYE: 1,
  LEG_BYE: 1,
} as const;

export type OutcomeKind = keyof typeof OUTCOME_WEIGHTS;

export type DeliveryOutcome = {
  batterRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  dismissalType: DismissalType | null;
  dismissedPosition: "striker" | "nonStriker" | null;
  isLegal: boolean;
};

export type BallForScore = {
  totalRuns: number;
  extraRuns: number;
  isLegal: boolean;
  dismissedPlayerId: string | null;
};

export type Score = {
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  extras: number;
};

export type CycleResult = {
  winnerTeamId: string | null;
  tied: boolean;
};

export type Batter = {
  id: string;
  jerseyNumber: number | null;
};

export type BatterState = {
  strikerId: string;
  nonStrikerId: string;
  usedBatterIds: string[];
  dismissedBatterIds: string[];
};

export type BallForBattingState = {
  strikerId: string;
  nonStrikerId: string;
  ballNumber: number;
  isLegal: boolean;
  batterRuns: number;
  extraRuns: number;
  extraType: ExtraType | null;
  dismissedPlayerId: string | null;
};

export type Bowler = {
  id: string;
  jerseyNumber: number | null;
};

export function chooseOutcome(random: () => number = Math.random): DeliveryOutcome {
  const roll = random();
  if (roll < 0 || roll >= 1) {
    throw new RangeError("Random source must return a value in [0, 1).");
  }

  let limit = 0;
  const kind = (Object.keys(OUTCOME_WEIGHTS) as OutcomeKind[]).find((outcome) => {
    limit += OUTCOME_WEIGHTS[outcome] / 100;
    return roll < limit;
  });

  if (!kind) {
    throw new Error("No delivery outcome matched the configured weights.");
  }

  switch (kind) {
    case "DOT":
      return {
        batterRuns: 0,
        extraRuns: 0,
        extraType: null,
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
    case "SINGLE":
      return {
        batterRuns: 1,
        extraRuns: 0,
        extraType: null,
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
    case "DOUBLE":
      return {
        batterRuns: 2,
        extraRuns: 0,
        extraType: null,
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
    case "TRIPLE":
      return {
        batterRuns: 3,
        extraRuns: 0,
        extraType: null,
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
    case "FOUR":
      return {
        batterRuns: 4,
        extraRuns: 0,
        extraType: null,
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
    case "SIX":
      return {
        batterRuns: 6,
        extraRuns: 0,
        extraType: null,
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
    case "WICKET": {
      const runOut = random() < 0.2;
      if (runOut && random() < 0.4) {
        return {
          batterRuns: 1,
          extraRuns: 0,
          extraType: null,
          dismissalType: "RUN_OUT",
          dismissedPosition: random() < 0.5 ? "nonStriker" : "striker",
          isLegal: true,
        };
      }
      const dismissals: DismissalType[] = ["BOWLED", "CAUGHT", "LBW", "STUMPED", "HIT_WICKET"];
      const index = Math.min(Math.floor(random() * dismissals.length), dismissals.length - 1);
      return {
        batterRuns: 0,
        extraRuns: 0,
        extraType: null,
        dismissalType: runOut ? "RUN_OUT" : dismissals[index]!,
        dismissedPosition:
          runOut && random() < 0.5 ? "nonStriker" : "striker",
        isLegal: true,
      };
    }
    case "WIDE":
      return {
        batterRuns: 0,
        extraRuns: 1,
        extraType: "WIDE",
        dismissalType: null,
        dismissedPosition: null,
        isLegal: false,
      };
    case "NO_BALL":
      return {
        batterRuns: 0,
        extraRuns: 1,
        extraType: "NO_BALL",
        dismissalType: null,
        dismissedPosition: null,
        isLegal: false,
      };
    case "BYE":
      return {
        batterRuns: 0,
        extraRuns: 1,
        extraType: "BYE",
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
    case "LEG_BYE":
      return {
        batterRuns: 0,
        extraRuns: 1,
        extraType: "LEG_BYE",
        dismissalType: null,
        dismissedPosition: null,
        isLegal: true,
      };
  }
}

export function calculateScore(balls: BallForScore[]): Score {
  return balls.reduce<Score>(
    (score, ball) => ({
      totalRuns: score.totalRuns + ball.totalRuns,
      wickets: score.wickets + Number(ball.dismissedPlayerId !== null),
      legalBalls: score.legalBalls + Number(ball.isLegal),
      extras: score.extras + ball.extraRuns,
    }),
    { totalRuns: 0, wickets: 0, legalBalls: 0, extras: 0 },
  );
}

export function getDeliveryPosition(legalBalls: number): {
  overNumber: number;
  ballNumber: number;
} {
  return {
    overNumber: Math.floor(legalBalls / 6) + 1,
    ballNumber: (legalBalls % 6) + 1,
  };
}

export function getRunRate(score: Score): number {
  return score.legalBalls === 0
    ? 0
    : score.totalRuns / (score.legalBalls / 6);
}

export function getOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function getInningsEndReason(
  score: Score,
  targetRuns: number | null,
): "ALL_OUT" | "OVERS_COMPLETE" | "TARGET_REACHED" | null {
  if (targetRuns !== null && score.totalRuns >= targetRuns) {
    return "TARGET_REACHED";
  }
  if (score.wickets >= 10) {
    return "ALL_OUT";
  }
  if (score.legalBalls >= 120) {
    return "OVERS_COMPLETE";
  }
  return null;
}

export function initialBatterState(players: Batter[]): BatterState {
  const lineup = [...players].sort(
    (left, right) =>
      (left.jerseyNumber ?? Number.MAX_SAFE_INTEGER) -
      (right.jerseyNumber ?? Number.MAX_SAFE_INTEGER),
  );
  const first = lineup[0];
  const second = lineup[1];
  if (!first || !second || first.id === second.id) {
    throw new Error("An innings requires at least two distinct batters.");
  }
  return {
    strikerId: first.id,
    nonStrikerId: second.id,
    usedBatterIds: [first.id, second.id],
    dismissedBatterIds: [],
  };
}

export function advanceBatterState(
  current: BatterState,
  ball: BallForBattingState,
  lineup: Batter[],
): BatterState {
  if (ball.strikerId === ball.nonStrikerId) {
    throw new Error("The striker and non-striker must be different players.");
  }

  let strikerId = ball.strikerId;
  let nonStrikerId = ball.nonStrikerId;
  const used = new Set([
    ...current.usedBatterIds,
    ball.strikerId,
    ball.nonStrikerId,
  ]);
  const dismissed = new Set(current.dismissedBatterIds);
  const completedRuns =
    ball.batterRuns +
    (ball.extraType === "BYE" || ball.extraType === "LEG_BYE"
      ? ball.extraRuns
      : 0);

  if (completedRuns % 2 === 1) {
    [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
  }

  if (ball.dismissedPlayerId !== null) {
    const dismissedId = ball.dismissedPlayerId;
    if (dismissedId !== strikerId && dismissedId !== nonStrikerId) {
      throw new Error("The dismissed player must be one of the current batters.");
    }
    dismissed.add(dismissedId);
    if (dismissed.size < 10) {
      const nextBatter = [...lineup]
        .sort(
          (left, right) =>
            (left.jerseyNumber ?? Number.MAX_SAFE_INTEGER) -
            (right.jerseyNumber ?? Number.MAX_SAFE_INTEGER),
        )
        .find((player) => !used.has(player.id) && !dismissed.has(player.id));
      if (!nextBatter) {
        throw new Error("No eligible batter remains to replace the dismissed player.");
      }
      used.add(nextBatter.id);
      if (dismissedId === strikerId) {
        strikerId = nextBatter.id;
      } else {
        nonStrikerId = nextBatter.id;
      }
    }
  }

  if (ball.isLegal && ball.ballNumber === 6) {
    [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
  }

  return {
    strikerId,
    nonStrikerId,
    usedBatterIds: [...used],
    dismissedBatterIds: [...dismissed],
  };
}

export function selectNextBowler(
  bowlers: Bowler[],
  oversByBowler: Map<string, number>,
  previousBowlerId: string | null,
  random: () => number = Math.random,
): string {
  const available = bowlers
    .filter(
      (bowler) =>
        bowler.id !== previousBowlerId &&
        (oversByBowler.get(bowler.id) ?? 0) < 4,
    )
    .sort(
      (left, right) =>
        (oversByBowler.get(left.id) ?? 0) -
        (oversByBowler.get(right.id) ?? 0),
    );
  const fewestOvers = available[0]
    ? (oversByBowler.get(available[0].id) ?? 0)
    : null;
  const leastUsed = available.filter(
    (bowler) => (oversByBowler.get(bowler.id) ?? 0) === fewestOvers,
  );
  if (leastUsed.length === 0) {
    throw new Error("No eligible bowler is available for the next over.");
  }
  const index = Math.min(
    Math.floor(random() * leastUsed.length),
    leastUsed.length - 1,
  );
  return leastUsed[index]!.id;
}

export function nextInnings(
  completedInnings: {
    cycleNumber: number;
    inningsNumber: number;
    battingTeamId: string;
    bowlingTeamId: string;
    totalRuns: number;
  },
): {
  cycleNumber: number;
  inningsNumber: number;
  battingTeamId: string;
  bowlingTeamId: string;
  targetRuns: number | null;
} {
  if (completedInnings.inningsNumber === 1) {
    return {
      cycleNumber: completedInnings.cycleNumber,
      inningsNumber: 2,
      battingTeamId: completedInnings.bowlingTeamId,
      bowlingTeamId: completedInnings.battingTeamId,
      targetRuns: completedInnings.totalRuns + 1,
    };
  }
  if (completedInnings.inningsNumber === 2) {
    return {
      cycleNumber: completedInnings.cycleNumber + 1,
      inningsNumber: 1,
      battingTeamId: completedInnings.battingTeamId,
      bowlingTeamId: completedInnings.bowlingTeamId,
      targetRuns: null,
    };
  }
  throw new Error(`Invalid innings number ${completedInnings.inningsNumber}.`);
}

export function getCycleResult(
  firstInningsRuns: number,
  secondInningsRuns: number,
  firstTeamId: string,
  secondTeamId: string,
): CycleResult {
  if (firstInningsRuns === secondInningsRuns) {
    return { winnerTeamId: null, tied: true };
  }
  return {
    winnerTeamId:
      firstInningsRuns > secondInningsRuns ? firstTeamId : secondTeamId,
    tied: false,
  };
}

export function statusAfterAction(
  currentStatus: SimulationState,
  action: SimulationAction,
): SimulationState {
  if (action === "RESTART") {
    return "RUNNING";
  }
  const expectedStatus =
    action === "START"
      ? "STOPPED"
      : action === "PAUSE"
        ? "RUNNING"
        : "PAUSED";
  if (currentStatus !== expectedStatus) {
    throw new HttpError(
      `${action} is not valid while simulation is ${currentStatus}`,
      409,
    );
  }
  return action === "PAUSE" ? "PAUSED" : "RUNNING";
}
