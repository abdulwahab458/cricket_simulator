import assert from "node:assert/strict";
import test from "node:test";
import type { prisma } from "../../config/database.js";
import {
  createMatchStatisticsService,
  getUnavailableMatchAnswer,
  selectRelevantMatchContext,
} from "./match-statistics.service.js";
import {
  matchStatisticsFixture,
  persistedMatchFixture,
} from "./match-statistics.test-fixtures.js";

function createDatabase(match: unknown = persistedMatchFixture()) {
  const queries: Array<Record<string, unknown>> = [];
  const database = {
    match: {
      findUnique: async (args: Record<string, unknown>) => {
        queries.push(args);
        return match;
      },
    },
  } as unknown as Pick<typeof prisma, "match">;
  return { database, queries };
}

test("match statistics derive the current scoreboard and player figures from persisted deliveries", async () => {
  const { database, queries } = createDatabase();
  const service = createMatchStatisticsService(database);
  const statistics = await service.getMatchStatistics("demo");

  assert.ok(statistics);
  assert.equal(statistics.match, "India vs Australia");
  assert.deepEqual(
    [
      statistics.currentInnings?.score,
      statistics.currentInnings?.wickets,
      statistics.currentInnings?.overs,
      statistics.currentInnings?.runRate,
      statistics.currentInnings?.extras,
    ],
    [11, 1, "0.3", 22, 1],
  );
  assert.equal(statistics.currentInnings?.striker, "Player Three");
  assert.equal(statistics.currentInnings?.nonStriker, "Player Two");
  assert.equal(statistics.currentInnings?.currentBowler, "Bowler One");
  assert.deepEqual(statistics.currentInnings?.topScorers[0], {
    name: "Player One",
    runs: 10,
    ballsFaced: 3,
    fours: 1,
    sixes: 1,
  });
  assert.deepEqual(statistics.currentInnings?.bowlers[0], {
    name: "Bowler One",
    runsConceded: 11,
    wickets: 1,
    legalBalls: 3,
    overs: "0.3",
    economy: 22,
  });
  assert.equal(statistics.previousInnings[0]?.score, 150);
  assert.equal(queries[0]?.where && (queries[0]?.where as { id: string }).id, "demo");
});

test("Ask context contains selected calculated fields, not raw delivery history", () => {
  const scoreContext = selectRelevantMatchContext(
    "What is the current score?",
    matchStatisticsFixture,
  );
  const battingContext = selectRelevantMatchContext(
    "Who is the top scorer?",
    matchStatisticsFixture,
  );
  const bowlingContext = selectRelevantMatchContext(
    "What are the bowling figures?",
    matchStatisticsFixture,
  );
  const previousContext = selectRelevantMatchContext(
    "What happened in the previous innings?",
    matchStatisticsFixture,
  );

  const currentScore = scoreContext.currentInnings as Record<string, unknown>;
  assert.equal(currentScore.score, 11);
  assert.equal("batters" in currentScore, false);
  assert.equal("balls" in currentScore, false);
  assert.deepEqual(
    (battingContext.currentInnings as Record<string, unknown>).topScorers,
    matchStatisticsFixture.currentInnings?.topScorers,
  );
  assert.equal(
    "bowlers" in (battingContext.currentInnings as Record<string, unknown>),
    false,
  );
  assert.deepEqual(
    (bowlingContext.currentInnings as Record<string, unknown>).bowlers,
    matchStatisticsFixture.currentInnings?.bowlers,
  );
  assert.equal(
    (previousContext.previousInnings as unknown[]).length,
    1,
  );
});

test("untracked catching statistics and unavailable current data are rejected by backend logic", () => {
  assert.match(
    getUnavailableMatchAnswer(
      "How many catches did the wicketkeeper take?",
      matchStatisticsFixture,
    ) ?? "",
    /not tracked/i,
  );
  assert.match(
    getUnavailableMatchAnswer("What is the current score?", {
      match: "Match",
      currentInnings: null,
      previousInnings: [],
    }) ?? "",
    /not available/i,
  );
});

test("nonexistent match returns null from the statistics service", async () => {
  const { database } = createDatabase(null);
  const service = createMatchStatisticsService(database);
  assert.equal(await service.getMatchStatistics("missing"), null);
});
