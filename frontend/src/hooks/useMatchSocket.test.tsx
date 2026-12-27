import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Socket } from "socket.io-client";
import { useMatchSocket } from "./useMatchSocket";
import type { BallEvent, LeaderboardResponse } from "../types/api";
import { chatFixture, makeBall } from "../test/fixtures";

type SocketListener = (payload?: unknown) => void;
type SocketRecord = {
  handlers: Map<string, SocketListener>;
  managerHandlers: Map<string, SocketListener>;
  emit(event: string, payload?: unknown): void;
  emitManager(event: string, payload?: unknown): void;
  query(): Record<string, string>;
  disconnected: boolean;
};

const harness = vi.hoisted(() => ({
  records: [] as SocketRecord[],
}));

vi.mock("socket.io-client", () => ({
  io: (_url: string, options: { query: Record<string, string> }) => {
    const handlers = new Map<string, SocketListener>();
    const managerHandlers = new Map<string, SocketListener>();
    let socket!: {
      io: {
        opts: { query: Record<string, string> };
        on(event: string, handler: SocketListener): unknown;
        removeAllListeners(): void;
      };
      on(event: string, handler: SocketListener): unknown;
      removeAllListeners(): void;
      disconnect(): void;
    };
    const record: SocketRecord = {
      handlers,
      managerHandlers,
      disconnected: false,
      emit: (event, payload) => handlers.get(event)?.(payload),
      emitManager: (event, payload) => managerHandlers.get(event)?.(payload),
      query: () => socket.io.opts.query,
    };
    socket = {
      io: {
        opts: { query: options.query },
        on: (event, handler) => {
          managerHandlers.set(event, handler);
          return socket.io;
        },
        removeAllListeners: () => managerHandlers.clear(),
      },
      on: (event, handler) => {
        handlers.set(event, handler);
        return socket;
      },
      removeAllListeners: () => handlers.clear(),
      disconnect: () => {
        record.disconnected = true;
      },
    };
    harness.records.push(record);
    return socket as unknown as Socket;
  },
}));

afterEach(() => {
  cleanup();
  harness.records.length = 0;
});

describe("useMatchSocket", () => {
  it("resumes with the last processed sequence and deduplicates ordered replay", () => {
    const onBall = vi.fn();
    const onCommentary = vi.fn();
    const onLeaderboard = vi.fn();
    const onChatMessage = vi.fn();
    const onReconnect = vi.fn();
    const handlers = { onBall, onCommentary, onLeaderboard, onChatMessage, onReconnect };
    const { result, unmount } = renderHook(() =>
      useMatchSocket("demo", 41, true, handlers),
    );
    const client = harness.records[0];
    if (!client) throw new Error("Socket client did not initialize.");

    expect(client.query()).toEqual({ matchId: "demo", since: "41" });
    act(() => client.emit("connect"));
    expect(result.current).toBe("live");

    const ball42: BallEvent = {
      type: "ball",
      seq: 42,
      matchId: "demo",
      ball: makeBall(42),
    };
    const ball43: BallEvent = {
      type: "ball",
      seq: 43,
      matchId: "demo",
      ball: makeBall(43),
    };
    const ball44: BallEvent = {
      type: "ball",
      seq: 44,
      matchId: "demo",
      ball: makeBall(44),
    };
    act(() => {
      client.emit("ball", ball42);
      client.emit("ball", ball44);
      client.emit("ball", ball43);
      client.emit("ball", ball43);
    });
    expect(onBall.mock.calls.map(([event]) => (event as BallEvent).seq)).toEqual([42, 43, 44]);

    act(() => client.emit("disconnect"));
    expect(result.current).toBe("reconnecting");
    act(() => client.emitManager("reconnect_attempt"));
    expect(client.query()).toEqual({ matchId: "demo", since: "44" });
    act(() => client.emit("connect"));
    expect(onReconnect).toHaveBeenCalledTimes(1);

    const leaderboard: LeaderboardResponse = { matchId: "demo", leaderboard: [] };
    act(() => {
      client.emit("ball:commentary", { matchId: "demo", seq: 44, commentary: "A clever shot." });
      client.emit("leaderboard:update", leaderboard);
      client.emit("chat:message", chatFixture);
      client.emit("chat:message", { ...chatFixture, matchId: "other" });
    });
    expect(onCommentary).toHaveBeenCalledWith({
      matchId: "demo",
      seq: 44,
      commentary: "A clever shot.",
    });
    expect(onLeaderboard).toHaveBeenCalledWith(leaderboard);
    expect(onChatMessage).toHaveBeenCalledTimes(1);

    unmount();
    expect(client.disconnected).toBe(true);
  });
});
