import type {
  Ball,
  ChatMessage,
  LeaderboardEntry,
  Match,
  User,
} from "../types/api";

export const fanUser: User = {
  id: "fan-1",
  name: "Asha Fan",
  email: "asha@example.com",
  role: "FAN",
};

export const adminUser: User = {
  id: "admin-1",
  name: "Match Admin",
  email: "admin@example.com",
  role: "ADMIN",
};

export const matchFixture: Match = {
  id: "demo",
  name: "India vs Australia",
  format: "T20",
  status: "ACTIVE",
  simulationStatus: "RUNNING",
  nextSeq: 4,
  currentCycleNumber: 1,
  currentInningsNumber: 1,
  homeTeam: { id: "india", name: "India", shortName: "IND" },
  awayTeam: { id: "australia", name: "Australia", shortName: "AUS" },
  innings: [
    {
      id: "innings-1",
      cycleNumber: 1,
      inningsNumber: 1,
      status: "IN_PROGRESS",
      totalRuns: 10,
      wickets: 1,
      legalBalls: 3,
      extras: 1,
      targetRuns: null,
      overs: "0.3",
      runRate: 20,
      battingTeam: { id: "india", name: "India", shortName: "IND" },
      bowlingTeam: { id: "australia", name: "Australia", shortName: "AUS" },
    },
  ],
};

export function makeBall(seq: number, overrides: Partial<Ball> = {}): Ball {
  return {
    inningsId: "innings-1",
    seq,
    overNumber: 1,
    ballNumber: seq,
    striker: { id: "batter-1", name: "R. Sharma", role: "BATTER", teamId: "india" },
    nonStriker: { id: "batter-2", name: "S. Gill", role: "BATTER", teamId: "india" },
    bowler: { id: "bowler-1", name: "P. Cummins", role: "BOWLER", teamId: "australia" },
    batterRuns: 4,
    extraRuns: 0,
    totalRuns: 4,
    extraType: null,
    isLegal: true,
    dismissalType: null,
    dismissedPlayer: null,
    createdAt: "2026-12-27T08:00:00.000Z",
    ...overrides,
  };
}

export const chatFixture: ChatMessage = {
  id: "message-1",
  matchId: "demo",
  userId: fanUser.id,
  senderName: fanUser.name,
  text: "What a shot!",
  createdAt: "2026-12-27T08:01:00.000Z",
  moderationStatus: "APPROVED",
};

export const leaderboardFixture: LeaderboardEntry[] = [
  { userId: "fan-2", name: "Ravi", points: 12 },
  { userId: fanUser.id, name: fanUser.name, points: 10 },
];
