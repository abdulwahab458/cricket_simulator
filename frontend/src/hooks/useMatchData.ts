import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  askApi,
  chatApi,
  leaderboardApi,
  matchApi,
  predictionApi,
  simulationApi,
} from "../services/api";
import type { ChatMessage, PredictionBucket, SimulationAction } from "../types/api";
import { mergeChatMessages } from "../lib/live-data";

export const matchKeys = {
  all: ["matches"] as const,
  balls: (matchId: string) => ["balls", matchId] as const,
  leaderboard: (matchId: string) => ["leaderboard", matchId] as const,
  chat: (matchId: string) => ["chat", matchId] as const,
};

export function useMatchesQuery() {
  return useQuery({ queryKey: matchKeys.all, queryFn: matchApi.listMatches });
}

export function useBallHistoryQuery(matchId: string, since: number, enabled: boolean) {
  return useQuery({
    queryKey: matchKeys.balls(matchId),
    queryFn: async () => matchApi.getBalls(matchId, since),
    enabled,
    staleTime: Infinity,
  });
}

export function useLeaderboardQuery(matchId: string, enabled: boolean) {
  return useQuery({
    queryKey: matchKeys.leaderboard(matchId),
    queryFn: () => leaderboardApi.get(matchId),
    enabled,
  });
}

export function useChatHistoryQuery(matchId: string, enabled: boolean) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: matchKeys.chat(matchId),
    queryFn: async () => {
      const fresh = await chatApi.history(matchId, { limit: 100, offset: 0 });
      const current = queryClient.getQueryData<ChatMessage[]>(matchKeys.chat(matchId)) ?? [];
      return mergeChatMessages(current, fresh.messages);
    },
    enabled,
  });
}

export function usePredictionMutation(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      innings: number;
      over: number;
      bucket: PredictionBucket;
    }) => predictionApi.submit(matchId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: matchKeys.leaderboard(matchId) });
    },
  });
}

export function useSendChatMutation(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => chatApi.send(matchId, text),
    onSuccess: (message) => {
      queryClient.setQueryData<ChatMessage[]>(matchKeys.chat(matchId), (current = []) =>
        mergeChatMessages(current, [message]),
      );
    },
  });
}

export function useAskMutation(matchId: string) {
  return useMutation({ mutationFn: (question: string) => askApi.ask(matchId, question) });
}

export function useSimulationMutation(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: SimulationAction) => simulationApi.act(matchId, action),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: matchKeys.all });
    },
  });
}
