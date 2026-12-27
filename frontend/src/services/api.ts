import { apiClient } from "../lib/api-client";
import type {
  AuthSession,
  Ball,
  ChatHistoryResponse,
  ChatMessage,
  LeaderboardResponse,
  MatchListResponse,
  Prediction,
  PredictionBucket,
  SimulationAction,
  SimulationResult,
  User,
} from "../types/api";

export const authApi = {
  async signup(input: { name: string; email: string; password: string }) {
    const { data } = await apiClient.post<AuthSession>("/auth/signup", input);
    return data;
  },
  async login(input: { email: string; password: string }) {
    const { data } = await apiClient.post<AuthSession>("/auth/login", input);
    return data;
  },
  async me() {
    const { data } = await apiClient.get<{ user: User }>("/auth/me");
    return data.user;
  },
};

export const matchApi = {
  async listMatches() {
    const { data } = await apiClient.get<MatchListResponse>("/matches");
    return data.matches;
  },
  async getBalls(matchId: string, since?: number) {
    const { data } = await apiClient.get<{ balls: Ball[] }>(
      `/matches/${encodeURIComponent(matchId)}/balls`,
      { params: since === undefined ? undefined : { since } },
    );
    return data.balls;
  },
};

export const predictionApi = {
  async submit(
    matchId: string,
    input: { innings: number; over: number; bucket: PredictionBucket },
  ) {
    const { data } = await apiClient.post<{ prediction: Prediction }>(
      `/matches/${encodeURIComponent(matchId)}/predictions`,
      input,
    );
    return data.prediction;
  },
};

export const leaderboardApi = {
  async get(matchId: string) {
    const { data } = await apiClient.get<LeaderboardResponse>(
      `/matches/${encodeURIComponent(matchId)}/leaderboard`,
    );
    return data;
  },
};

export const chatApi = {
  async history(matchId: string, input: { limit: number; offset: number }) {
    const { data } = await apiClient.get<ChatHistoryResponse>(
      `/matches/${encodeURIComponent(matchId)}/chat`,
      { params: input },
    );
    return data;
  },
  async send(matchId: string, text: string) {
    const { data } = await apiClient.post<{ message: ChatMessage }>(
      `/matches/${encodeURIComponent(matchId)}/chat`,
      { text },
    );
    return data.message;
  },
};

export const askApi = {
  async ask(matchId: string, question: string) {
    const { data } = await apiClient.post<{ answer: string }>(
      `/matches/${encodeURIComponent(matchId)}/ask`,
      { question },
    );
    return data.answer;
  },
};

export const simulationApi = {
  async act(matchId: string, action: SimulationAction) {
    const { data } = await apiClient.post<{ match: SimulationResult }>(
      `/matches/${encodeURIComponent(matchId)}/simulate`,
      { action },
    );
    return data.match;
  },
};
