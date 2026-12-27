import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
import { getDeliveryPosition, getOvers, getRunRate, advanceBatterState, initialBatterState } from "../simulator/simulation.rules.js";

const matchStatisticsSelect = {
  id: true,
  name: true,
  currentCycleNumber: true,
  currentInningsNumber: true,
  innings: {
    orderBy: [{ cycleNumber: "desc" }, { inningsNumber: "desc" }],
    take: 4,
    select: {
      id: true,
      cycleNumber: true,
      inningsNumber: true,
      status: true,
      totalRuns: true,
      wickets: true,
      legalBalls: true,
      extras: true,
      targetRuns: true,
      battingTeam: {
        select: {
          name: true,
          players: {
            orderBy: { jerseyNumber: "asc" },
            select: { id: true, name: true, jerseyNumber: true },
          },
        },
      },
      bowlingTeam: { select: { name: true } },
      balls: {
        orderBy: { seq: "asc" },
        select: {
          overNumber: true,
          ballNumber: true,
          strikerId: true,
          nonStrikerId: true,
          bowlerId: true,
          batterRuns: true,
          extraRuns: true,
          totalRuns: true,
          extraType: true,
          isLegal: true,
          dismissalType: true,
          dismissedPlayerId: true,
          striker: { select: { name: true } },
          nonStriker: { select: { name: true } },
          bowler: { select: { name: true } },
          dismissedPlayer: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.MatchSelect;

type StatisticsMatch = Prisma.MatchGetPayload<{
  select: typeof matchStatisticsSelect;
}>;
type StatisticsInnings = StatisticsMatch["innings"][number];

export type BatterFigure = {
  name: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
};

export type BowlerFigure = {
  name: string;
  runsConceded: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  economy: number;
};

export type InningsStatistics = {
  cycle: number;
  innings: number;
  status: string;
  battingTeam: string;
  bowlingTeam: string;
  score: number;
  wickets: number;
  overs: string;
  runRate: number;
  extras: number;
  target: number | null;
  topScorers: BatterFigure[];
  batters: BatterFigure[];
  bowlers: BowlerFigure[];
};

export type CurrentInningsStatistics = InningsStatistics & {
  striker: string | null;
  nonStriker: string | null;
  currentBowler: string | null;
  lastDelivery: {
    over: number;
    ball: number;
    striker: string;
    bowler: string;
    batterRuns: number;
    extraRuns: number;
    totalRuns: number;
    extraType: string | null;
    dismissalType: string | null;
    dismissedPlayer: string | null;
  } | null;
};

export type MatchStatistics = {
  match: string;
  currentInnings: CurrentInningsStatistics | null;
  previousInnings: InningsStatistics[];
};

function calculateInningsStatistics(
  innings: StatisticsInnings,
): InningsStatistics {
  const batters = new Map<string, BatterFigure>();
  const bowlers = new Map<string, {
    name: string;
    runsConceded: number;
    wickets: number;
    legalBalls: number;
  }>();

  for (const ball of innings.balls) {
    const batter = batters.get(ball.strikerId) ?? {
      name: ball.striker.name,
      runs: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
    };
    batter.runs += ball.batterRuns;
    batter.ballsFaced += Number(ball.extraType !== "WIDE");
    batter.fours += Number(ball.batterRuns === 4);
    batter.sixes += Number(ball.batterRuns === 6);
    batters.set(ball.strikerId, batter);

    const bowler = bowlers.get(ball.bowlerId) ?? {
      name: ball.bowler.name,
      runsConceded: 0,
      wickets: 0,
      legalBalls: 0,
    };
    bowler.runsConceded +=
      ball.batterRuns +
      (ball.extraType === "WIDE" || ball.extraType === "NO_BALL"
        ? ball.extraRuns
        : 0);
    bowler.legalBalls += Number(ball.isLegal);
    bowler.wickets += Number(
      ball.dismissedPlayerId !== null &&
        ball.dismissalType !== "RUN_OUT" &&
        ball.dismissalType !== "RETIRED_HURT" &&
        ball.dismissalType !== "OTHER",
    );
    bowlers.set(ball.bowlerId, bowler);
  }

  const batterFigures = [...batters.values()].sort(
    (left, right) => right.runs - left.runs || left.name.localeCompare(right.name),
  );
  const bowlerFigures: BowlerFigure[] = [...bowlers.values()]
    .map((bowler) => ({
      ...bowler,
      overs: getOvers(bowler.legalBalls),
      economy:
        bowler.legalBalls === 0
          ? 0
          : bowler.runsConceded / (bowler.legalBalls / 6),
    }))
    .sort((left, right) => right.wickets - left.wickets || left.name.localeCompare(right.name));

  return {
    cycle: innings.cycleNumber,
    innings: innings.inningsNumber,
    status: innings.status,
    battingTeam: innings.battingTeam.name,
    bowlingTeam: innings.bowlingTeam.name,
    score: innings.totalRuns,
    wickets: innings.wickets,
    overs: getOvers(innings.legalBalls),
    runRate: getRunRate({
      totalRuns: innings.totalRuns,
      wickets: innings.wickets,
      legalBalls: innings.legalBalls,
      extras: innings.extras,
    }),
    extras: innings.extras,
    target: innings.targetRuns,
    topScorers: batterFigures.slice(0, 3),
    batters: batterFigures,
    bowlers: bowlerFigures,
  };
}

function currentPlayers(innings: StatisticsInnings): {
  striker: string | null;
  nonStriker: string | null;
} {
  if (innings.balls.length === 0 || innings.battingTeam.players.length < 2) {
    return { striker: null, nonStriker: null };
  }

  const lineup = innings.battingTeam.players;
  let state = initialBatterState(lineup);
  for (const ball of innings.balls) {
    state = advanceBatterState(state, ball, lineup);
  }
  const names = new Map(lineup.map((player) => [player.id, player.name]));
  return {
    striker: names.get(state.strikerId) ?? null,
    nonStriker: names.get(state.nonStrikerId) ?? null,
  };
}

function toCurrentInnings(
  innings: StatisticsInnings,
): CurrentInningsStatistics {
  const statistics = calculateInningsStatistics(innings);
  const players = currentPlayers(innings);
  const latestBall = innings.balls.at(-1);
  const nextOverNumber = getDeliveryPosition(innings.legalBalls).overNumber;
  const currentBowler =
    latestBall?.overNumber === nextOverNumber ? latestBall.bowler.name : null;

  return {
    ...statistics,
    ...players,
    currentBowler,
    lastDelivery: latestBall
      ? {
          over: latestBall.overNumber,
          ball: latestBall.ballNumber,
          striker: latestBall.striker.name,
          bowler: latestBall.bowler.name,
          batterRuns: latestBall.batterRuns,
          extraRuns: latestBall.extraRuns,
          totalRuns: latestBall.totalRuns,
          extraType: latestBall.extraType,
          dismissalType: latestBall.dismissalType,
          dismissedPlayer: latestBall.dismissedPlayer?.name ?? null,
        }
      : null,
  };
}

export function createMatchStatisticsService(
  database: Pick<typeof prisma, "match"> = prisma,
) {
  return {
    async getMatchStatistics(matchId: string): Promise<MatchStatistics | null> {
      const match = await database.match.findUnique({
        where: { id: matchId },
        select: matchStatisticsSelect,
      });
      if (!match) {
        return null;
      }

      const activeInnings = match.innings.find(
        (innings) =>
          innings.cycleNumber === match.currentCycleNumber &&
          innings.inningsNumber === match.currentInningsNumber &&
          innings.status === "IN_PROGRESS",
      );
      return {
        match: match.name,
        currentInnings: activeInnings
          ? toCurrentInnings(activeInnings)
          : null,
        previousInnings: match.innings
          .filter((innings) => innings.id !== activeInnings?.id)
          .map(calculateInningsStatistics),
      };
    },
  };
}

export type MatchStatisticsService = ReturnType<
  typeof createMatchStatisticsService
>;

export const matchStatisticsService = createMatchStatisticsService();

const untrackedInformation = [
  {
    pattern: /\b(catches?|caught by|fielders?|fielding figures)\b/i,
    response: "Catching and fielding statistics are not tracked in the match data.",
  },
  {
    pattern: /\b(weather|temperature|pitch condition|field placement|crowd|injur(?:y|ies|ed))\b/i,
    response: "That information is not available in the match data.",
  },
];

export function getUnavailableMatchAnswer(
  question: string,
  statistics: MatchStatistics,
): string | null {
  const unsupported = untrackedInformation.find(({ pattern }) =>
    pattern.test(question),
  );
  if (unsupported) {
    return unsupported.response;
  }
  if (
    !statistics.currentInnings &&
    !/\b(previous|prior|completed|first innings|second innings)\b/i.test(question)
  ) {
    return "Current innings information is not available.";
  }
  if (
    !statistics.currentInnings &&
    statistics.previousInnings.length === 0
  ) {
    return "No innings statistics are available yet.";
  }
  if (
    statistics.currentInnings &&
    /\b(current bowler|who is bowling|striker|non-striker)\b/i.test(question)
  ) {
    if (
      /\b(current bowler|who is bowling)\b/i.test(question) &&
      statistics.currentInnings.currentBowler === null
    ) {
      return "A current bowler is not available for this over yet.";
    }
    if (
      /\bstriker\b/i.test(question) &&
      statistics.currentInnings.striker === null
    ) {
      return "Current batter information is not available yet.";
    }
    if (
      /\bnon-striker\b/i.test(question) &&
      statistics.currentInnings.nonStriker === null
    ) {
      return "Current batter information is not available yet.";
    }
  }
  if (
    statistics.currentInnings &&
    /\b(top scorer|most runs|who scored|leading scorer)\b/i.test(question) &&
    statistics.currentInnings.batters.length === 0
  ) {
    return "Batter scoring statistics are not available yet.";
  }
  return null;
}

export function selectRelevantMatchContext(
  question: string,
  statistics: MatchStatistics,
): Record<string, unknown> {
  const normalized = question.toLowerCase();
  const battingRequested =
    /\b(top scorer|most runs|scored|batter|batsman|batting|striker|non-striker|four|fours|boundary|boundaries|six|sixes|balls faced|strike rate)\b/i.test(
      normalized,
    );
  const bowlingRequested =
    /\b(bowler|bowling|wicket|wickets|economy|overs bowled)\b/i.test(
      normalized,
    );
  const deliveryRequested =
    /\b(last ball|last delivery|previous ball|previous delivery)\b/i.test(
      normalized,
    );
  const previousRequested =
    /\b(previous|prior|completed|first innings|second innings)\b/i.test(
      normalized,
    );

  const selectInnings = (innings: InningsStatistics | CurrentInningsStatistics) => {
    const result: Record<string, unknown> = {
      cycle: innings.cycle,
      innings: innings.innings,
      status: innings.status,
      battingTeam: innings.battingTeam,
      bowlingTeam: innings.bowlingTeam,
      score: innings.score,
      wickets: innings.wickets,
      overs: innings.overs,
      runRate: innings.runRate,
      extras: innings.extras,
      target: innings.target,
    };
    if (battingRequested) {
      result.topScorers = innings.topScorers;
      result.batters = innings.batters;
      if ("striker" in innings) {
        result.striker = innings.striker;
        result.nonStriker = innings.nonStriker;
      }
    }
    if (bowlingRequested) {
      result.bowlers = innings.bowlers;
      if ("currentBowler" in innings) {
        result.currentBowler = innings.currentBowler;
      }
    }
    if (deliveryRequested && "lastDelivery" in innings) {
      result.lastDelivery = innings.lastDelivery;
    }
    return result;
  };

  return {
    match: statistics.match,
    currentInnings: statistics.currentInnings
      ? selectInnings(statistics.currentInnings)
      : null,
    previousInnings: previousRequested
      ? statistics.previousInnings.map(selectInnings)
      : [],
  };
}
