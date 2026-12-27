import assert from "node:assert/strict";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import { prisma } from "../../config/database.js";
import { createApp } from "../../app.js";
import { createMatchesRouter } from "./matches.routes.js";
import { createMatchesService } from "./matches.service.js";

const createdAt = new Date("2026-12-26T08:00:00.000Z");

const teamIndia = { id: "team-india", name: "India", shortName: "IND" };
const teamAustralia = {
  id: "team-australia",
  name: "Australia",
  shortName: "AUS",
};

const matchRow = {
  id: "demo",
  name: "India vs Australia",
  format: "T20",
  status: "ACTIVE",
  simulationStatus: "RUNNING",
  nextSeq: 48,
  currentCycleNumber: 3,
  currentInningsNumber: 2,
  homeTeam: teamIndia,
  awayTeam: teamAustralia,
  innings: [
    {
      id: "innings-3-2",
      cycleNumber: 3,
      inningsNumber: 2,
      status: "IN_PROGRESS",
      totalRuns: 23,
      wickets: 1,
      legalBalls: 8,
      extras: 2,
      targetRuns: 151,
      battingTeam: teamAustralia,
      bowlingTeam: teamIndia,
    },
  ],
};

function player(id: string, name: string, teamId: string) {
  return { id, name, role: "BATTER", teamId };
}

const ballHistory = [
  {
    inningsId: "innings-3-2",
    seq: 47,
    overNumber: 2,
    ballNumber: 3,
    striker: player("p3", "Batter Three", "team-australia"),
    nonStriker: player("p4", "Batter Four", "team-australia"),
    bowler: player("p5", "Bowler One", "team-india"),
    batterRuns: 4,
    extraRuns: 0,
    totalRuns: 4,
    extraType: null,
    isLegal: true,
    dismissalType: null,
    dismissedPlayer: null,
    createdAt,
  },
  {
    inningsId: "innings-3-2",
    seq: 45,
    overNumber: 2,
    ballNumber: 1,
    striker: player("p1", "Batter One", "team-australia"),
    nonStriker: player("p2", "Batter Two", "team-australia"),
    bowler: player("p5", "Bowler One", "team-india"),
    batterRuns: 1,
    extraRuns: 0,
    totalRuns: 1,
    extraType: null,
    isLegal: true,
    dismissalType: null,
    dismissedPlayer: null,
    createdAt,
  },
  {
    inningsId: "innings-3-2",
    seq: 46,
    overNumber: 2,
    ballNumber: 2,
    striker: player("p2", "Batter Two", "team-australia"),
    nonStriker: player("p1", "Batter One", "team-australia"),
    bowler: player("p5", "Bowler One", "team-india"),
    batterRuns: 0,
    extraRuns: 1,
    totalRuns: 1,
    extraType: "WIDE",
    isLegal: false,
    dismissalType: "RUN_OUT",
    dismissedPlayer: player("p1", "Batter One", "team-australia"),
    createdAt,
  },
];

type MatchQuery = {
  where: { id: string };
  take?: number;
  select: {
    balls: {
      where?: { seq: { gt: number } };
      orderBy: { seq: "asc" };
    };
  };
};

function makeDatabase(options?: {
  matches?: typeof matchRow[];
  deliveries?: typeof ballHistory;
  failListQuery?: boolean;
}) {
  const queries: MatchQuery[] = [];
  const matches = options?.matches ?? [matchRow];
  const deliveries = options?.deliveries ?? ballHistory;

  const database = {
    match: {
      findMany: async () => {
        if (options?.failListQuery) {
          throw new Error("Database unavailable");
        }
        return matches;
      },
      findUnique: async (args: MatchQuery) => {
        queries.push(args);
        if (!matches.some((match) => match.id === args.where.id)) {
          return null;
        }
        const filtered = deliveries
          .filter(
            (ball) =>
              args.select.balls.where === undefined ||
              ball.seq > args.select.balls.where.seq.gt,
          )
          .sort((left, right) => left.seq - right.seq);
        return { balls: filtered };
      },
    },
  } as unknown as Pick<typeof prisma, "match">;

  return { database, queries };
}

async function startTestApi(
  context: TestContext,
  database: Pick<typeof prisma, "match">,
): Promise<string> {
  const service = createMatchesService(database);
  const app = createApp(createMatchesRouter(service));
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  context.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  );

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("The test API did not bind to a TCP port.");
  }
  return `http://127.0.0.1:${address.port}/api/matches`;
}

test("GET /api/matches returns match, teams, current innings, and persisted scoreboard", async (context) => {
  const { database } = makeDatabase();
  const endpoint = await startTestApi(context, database);
  const response = await fetch(endpoint);
  const body = (await response.json()) as {
    matches: Array<{
      id: string;
      currentCycleNumber: number;
      currentInningsNumber: number;
      homeTeam: { shortName: string };
      awayTeam: { shortName: string };
      innings: Array<{
        cycleNumber: number;
        inningsNumber: number;
        status: string;
        totalRuns: number;
        wickets: number;
        legalBalls: number;
        extras: number;
        overs: string;
        runRate: number;
        targetRuns: number | null;
        battingTeam: { shortName: string };
        bowlingTeam: { shortName: string };
      }>;
    }>;
  };

  assert.equal(response.status, 200);
  assert.equal(body.matches[0]?.id, "demo");
  assert.deepEqual(
    [
      body.matches[0]?.currentCycleNumber,
      body.matches[0]?.currentInningsNumber,
      body.matches[0]?.homeTeam.shortName,
      body.matches[0]?.awayTeam.shortName,
    ],
    [3, 2, "IND", "AUS"],
  );
  assert.deepEqual(body.matches[0]?.innings[0], {
    ...matchRow.innings[0],
    overs: "1.2",
    runRate: 17.25,
  });
});

test("GET /api/matches/:id/balls returns complete history in ascending seq order", async (context) => {
  const { database, queries } = makeDatabase();
  const endpoint = await startTestApi(context, database);
  const response = await fetch(`${endpoint}/demo/balls`);
  const body = (await response.json()) as { balls: typeof ballHistory };

  assert.equal(response.status, 200);
  assert.deepEqual(
    body.balls.map((ball) => ball.seq),
    [45, 46, 47],
  );
  assert.equal(body.balls[0]?.striker.name, "Batter One");
  assert.equal(body.balls[0]?.inningsId, "innings-3-2");
  assert.equal(body.balls[1]?.extraType, "WIDE");
  assert.equal(body.balls[1]?.dismissedPlayer?.id, "p1");
  assert.equal(body.balls[2]?.dismissedPlayer, null);
  assert.ok(body.balls[0]?.createdAt);
  assert.deepEqual(queries[0]?.select.balls.orderBy, { seq: "asc" });
  assert.equal(queries[0]?.select.balls.where, undefined);
  assert.equal(queries[0]?.take, undefined);
});

test("since filters strictly greater than the sequence and preserves ascending order", async (context) => {
  const { database, queries } = makeDatabase();
  const endpoint = await startTestApi(context, database);
  const response = await fetch(`${endpoint}/demo/balls?since=45`);
  const body = (await response.json()) as { balls: typeof ballHistory };

  assert.equal(response.status, 200);
  assert.deepEqual(
    body.balls.map((ball) => ball.seq),
    [46, 47],
  );
  assert.deepEqual(queries[0]?.select.balls.where, { seq: { gt: 45 } });
});

test("existing matches with no balls return an empty array; missing IDs return 404", async (context) => {
  const emptyMatch = { ...matchRow, id: "empty" };
  const { database } = makeDatabase({
    matches: [matchRow, emptyMatch],
    deliveries: [],
  });
  const endpoint = await startTestApi(context, database);

  const emptyResponse = await fetch(`${endpoint}/empty/balls`);
  assert.equal(emptyResponse.status, 200);
  assert.deepEqual(await emptyResponse.json(), { balls: [] });

  const missingResponse = await fetch(`${endpoint}/missing/balls`);
  assert.equal(missingResponse.status, 404);
  assert.deepEqual(await missingResponse.json(), {
    status: "error",
    message: "Match not found",
  });
});

test("invalid match IDs and since values return HTTP 400", async (context) => {
  const { database } = makeDatabase();
  const endpoint = await startTestApi(context, database);

  for (const invalidSince of [
    "-1",
    "1.5",
    "abc",
    "1x",
    "",
    "9007199254740992",
  ]) {
    const response = await fetch(
      `${endpoint}/demo/balls?since=${encodeURIComponent(invalidSince)}`,
    );
    assert.equal(response.status, 400, `since=${invalidSince}`);
  }

  const duplicateSince = await fetch(
    `${endpoint}/demo/balls?since=1&since=2`,
  );
  assert.equal(duplicateSince.status, 400);

  const blankId = await fetch(`${endpoint}/%20/balls`);
  assert.equal(blankId.status, 400);

  const missingId = await fetch(`${endpoint}/balls`);
  assert.equal(missingId.status, 400);

  const emptyPathId = await fetch(`${endpoint}//balls`);
  assert.equal(emptyPathId.status, 400);
});

test("GET /api/matches returns an empty array when there are no matches", async (context) => {
  const { database } = makeDatabase({ matches: [] });
  const endpoint = await startTestApi(context, database);
  const response = await fetch(endpoint);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { matches: [] });
});

test("unexpected match database errors use centralized HTTP 500 handling", async (context) => {
  const { database } = makeDatabase({ failListQuery: true });
  const endpoint = await startTestApi(context, database);
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const response = await fetch(endpoint);
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      status: "error",
      message: "Internal server error",
    });
  } finally {
    console.error = originalConsoleError;
  }
});
