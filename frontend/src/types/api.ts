export type UserRole = "FAN" | "ADMIN";

export type User = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

export type AuthSession = {
  token: string;
  user: User;
};

export type Team = {
  id: string;
  name: string;
  shortName: string;
};

export type Innings = {
  id: string;
  cycleNumber: number;
  inningsNumber: number;
  status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  extras: number;
  targetRuns: number | null;
  overs: string;
  runRate: number;
  battingTeam: Team;
  bowlingTeam: Team;
};

export type Match = {
  id: string;
  name: string;
  format: "T20";
  status: "ACTIVE" | "ARCHIVED";
  simulationStatus: "RUNNING" | "PAUSED" | "STOPPED";
  nextSeq: number;
  currentCycleNumber: number;
  currentInningsNumber: number;
  homeTeam: Team;
  awayTeam: Team;
  innings: Innings[];
};

export type MatchListResponse = {
  matches: Match[];
};

export type PlayerSummary = {
  id: string;
  name: string;
  role: string;
  teamId: string;
};

export type Ball = {
  inningsId: string;
  seq: number;
  overNumber: number;
  ballNumber: number;
  striker: PlayerSummary;
  nonStriker: PlayerSummary;
  bowler: PlayerSummary;
  batterRuns: number;
  extraRuns: number;
  totalRuns: number;
  extraType: string | null;
  isLegal: boolean;
  dismissalType: string | null;
  dismissedPlayer: PlayerSummary | null;
  createdAt: string;
  commentary?: string;
};

export type BallEvent = {
  type: "ball";
  seq: number;
  matchId: string;
  ball: Ball;
};

export type LeaderboardEntry = {
  userId: string;
  name: string;
  points: number;
};

export type LeaderboardResponse = {
  matchId: string;
  leaderboard: LeaderboardEntry[];
};

export type ChatMessage = {
  id: string;
  matchId: string;
  userId: string;
  senderName: string;
  text: string;
  createdAt: string;
  moderationStatus: "APPROVED";
};

export type ChatHistoryResponse = {
  messages: ChatMessage[];
  pagination: {
    limit: number;
    offset: number;
  };
};

export type PredictionBucket =
  | "ZERO_TO_FIVE"
  | "SIX_TO_TEN"
  | "ELEVEN_PLUS";

export type Prediction = {
  id: string;
  userId: string;
  matchId: string;
  inningsId: string;
  overNumber: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  pointsAwarded: number;
  status: "PENDING" | "SETTLED";
  createdAt: string;
  settledAt: string | null;
};

export type SimulationAction = "START" | "PAUSE" | "RESUME" | "RESTART";

export type SimulationResult = {
  id: string;
  simulationStatus: "RUNNING" | "PAUSED" | "STOPPED";
  currentCycleNumber: number;
  currentInningsNumber: number;
  nextSeq: number;
};

export type ApiErrorResponse = {
  status?: string;
  message?: string;
  issues?: Array<{ message?: string; path?: Array<string | number> }>;
};
