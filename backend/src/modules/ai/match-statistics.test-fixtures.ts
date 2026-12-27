import type { MatchStatistics } from "./match-statistics.service.js";

export const matchStatisticsFixture: MatchStatistics = {
  match: "India vs Australia",
  currentInnings: {
    cycle: 2,
    innings: 1,
    status: "IN_PROGRESS",
    battingTeam: "India",
    bowlingTeam: "Australia",
    score: 11,
    wickets: 1,
    overs: "0.3",
    runRate: 22,
    extras: 1,
    target: null,
    striker: "Player Three",
    nonStriker: "Player Two",
    currentBowler: "Bowler One",
    lastDelivery: {
      over: 1,
      ball: 4,
      striker: "Player One",
      bowler: "Bowler One",
      batterRuns: 0,
      extraRuns: 0,
      totalRuns: 0,
      extraType: null,
      dismissalType: "BOWLED",
      dismissedPlayer: "Player One",
    },
    topScorers: [
      { name: "Player One", runs: 10, ballsFaced: 3, fours: 1, sixes: 1 },
    ],
    batters: [
      { name: "Player One", runs: 10, ballsFaced: 3, fours: 1, sixes: 1 },
    ],
    bowlers: [
      {
        name: "Bowler One",
        runsConceded: 11,
        wickets: 1,
        legalBalls: 3,
        overs: "0.3",
        economy: 22,
      },
    ],
  },
  previousInnings: [
    {
      cycle: 1,
      innings: 2,
      status: "COMPLETED",
      battingTeam: "Australia",
      bowlingTeam: "India",
      score: 150,
      wickets: 5,
      overs: "20.0",
      runRate: 7.5,
      extras: 6,
      target: 160,
      topScorers: [
        { name: "Player Four", runs: 50, ballsFaced: 40, fours: 5, sixes: 1 },
      ],
      batters: [
        { name: "Player Four", runs: 50, ballsFaced: 40, fours: 5, sixes: 1 },
      ],
      bowlers: [
        {
          name: "Bowler Two",
          runsConceded: 25,
          wickets: 2,
          legalBalls: 24,
          overs: "4.0",
          economy: 6.25,
        },
      ],
    },
  ],
};

export function persistedMatchFixture() {
  const player = (id: string, name: string) => ({
    id,
    name,
    jerseyNumber: Number(id.slice(1)) || 1,
  });
  const batterOne = player("p1", "Player One");
  const batterTwo = player("p2", "Player Two");
  const batterThree = player("p3", "Player Three");
  const bowler = { id: "b1", name: "Bowler One" };
  const ball = (values: {
    ballNumber: number;
    batterRuns: number;
    extraRuns: number;
    totalRuns: number;
    extraType: string | null;
    isLegal: boolean;
    dismissedPlayerId: string | null;
    dismissalType: string | null;
  }) => ({
    overNumber: 1,
    strikerId: "p1",
    nonStrikerId: "p2",
    bowlerId: "b1",
    striker: { name: "Player One" },
    nonStriker: { name: "Player Two" },
    bowler,
    dismissedPlayer: values.dismissedPlayerId
      ? { name: "Player One" }
      : null,
    ...values,
  });

  return {
    id: "demo",
    name: "India vs Australia",
    currentCycleNumber: 2,
    currentInningsNumber: 1,
    innings: [
      {
        id: "innings-current",
        cycleNumber: 2,
        inningsNumber: 1,
        status: "IN_PROGRESS",
        totalRuns: 11,
        wickets: 1,
        legalBalls: 3,
        extras: 1,
        targetRuns: null,
        battingTeam: {
          name: "India",
          players: [batterOne, batterTwo, batterThree],
        },
        bowlingTeam: { name: "Australia" },
        balls: [
          ball({
            ballNumber: 1,
            batterRuns: 4,
            extraRuns: 0,
            totalRuns: 4,
            extraType: null,
            isLegal: true,
            dismissedPlayerId: null,
            dismissalType: null,
          }),
          ball({
            ballNumber: 2,
            batterRuns: 0,
            extraRuns: 1,
            totalRuns: 1,
            extraType: "WIDE",
            isLegal: false,
            dismissedPlayerId: null,
            dismissalType: null,
          }),
          ball({
            ballNumber: 3,
            batterRuns: 6,
            extraRuns: 0,
            totalRuns: 6,
            extraType: null,
            isLegal: true,
            dismissedPlayerId: null,
            dismissalType: null,
          }),
          ball({
            ballNumber: 4,
            batterRuns: 0,
            extraRuns: 0,
            totalRuns: 0,
            extraType: null,
            isLegal: true,
            dismissedPlayerId: "p1",
            dismissalType: "BOWLED",
          }),
        ],
      },
      {
        id: "innings-previous",
        cycleNumber: 1,
        inningsNumber: 2,
        status: "COMPLETED",
        totalRuns: 150,
        wickets: 5,
        legalBalls: 120,
        extras: 6,
        targetRuns: 160,
        battingTeam: {
          name: "Australia",
          players: [player("p4", "Player Four"), player("p5", "Player Five")],
        },
        bowlingTeam: { name: "India" },
        balls: [
          {
            overNumber: 1,
            ballNumber: 1,
            strikerId: "p4",
            nonStrikerId: "p5",
            bowlerId: "b2",
            batterRuns: 50,
            extraRuns: 0,
            totalRuns: 50,
            extraType: null,
            isLegal: true,
            dismissalType: null,
            dismissedPlayerId: null,
            striker: { name: "Player Four" },
            nonStriker: { name: "Player Five" },
            bowler: { id: "b2", name: "Bowler Two" },
            dismissedPlayer: null,
          },
        ],
      },
    ],
  };
}
