import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { AuthProvider } from "../context/AuthContext";
import { AUTH_STORAGE_KEY } from "../lib/api-client";
import type { BallEvent, ChatMessage, LeaderboardResponse, User } from "../types/api";
import { adminUser, chatFixture, fanUser, leaderboardFixture, makeBall, matchFixture } from "../test/fixtures";

type SocketHandlers = {
  onBall(event: BallEvent): void;
  onCommentary(event: { matchId: string; seq: number; commentary: string }): void;
  onLeaderboard(event: LeaderboardResponse): void;
  onChatMessage(event: ChatMessage): void;
  onReconnect?(): void;
};

const harness = vi.hoisted(() => ({
  api: {
    authLogin: vi.fn(),
    authSignup: vi.fn(),
    authMe: vi.fn(),
    listMatches: vi.fn(),
    getBalls: vi.fn(),
    submitPrediction: vi.fn(),
    getLeaderboard: vi.fn(),
    chatHistory: vi.fn(),
    sendChat: vi.fn(),
    ask: vi.fn(),
    simulation: vi.fn(),
  },
  socket: { handlers: null as SocketHandlers | null },
}));

vi.mock("../services/api", () => ({
  authApi: {
    login: harness.api.authLogin,
    signup: harness.api.authSignup,
    me: harness.api.authMe,
  },
  matchApi: {
    listMatches: harness.api.listMatches,
    getBalls: harness.api.getBalls,
  },
  predictionApi: { submit: harness.api.submitPrediction },
  leaderboardApi: { get: harness.api.getLeaderboard },
  chatApi: {
    history: harness.api.chatHistory,
    send: harness.api.sendChat,
  },
  askApi: { ask: harness.api.ask },
  simulationApi: { act: harness.api.simulation },
}));

vi.mock("../hooks/useMatchSocket", () => ({
  useMatchSocket: (
    _matchId: string | undefined,
    _initialSequence: number,
    enabled: boolean,
    handlers: SocketHandlers,
  ) => {
    harness.socket.handlers = enabled ? handlers : null;
    return enabled ? "live" : "connecting";
  },
}));

function renderAt(path = "/") {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function persistSession(user: User) {
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({
    token: `${user.role.toLowerCase()}-token`,
    user,
  }));
}

function apiError(status: number, message: string) {
  return {
    isAxiosError: true,
    response: { status, data: { status: "error", message } },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  window.localStorage.clear();
  harness.socket.handlers = null;
  vi.clearAllMocks();
  harness.api.authMe.mockResolvedValue(fanUser);
  harness.api.authLogin.mockResolvedValue({ token: "fan-token", user: fanUser });
  harness.api.authSignup.mockResolvedValue({ token: "new-token", user: fanUser });
  harness.api.listMatches.mockResolvedValue([matchFixture]);
  harness.api.getBalls.mockResolvedValue([makeBall(1)]);
  harness.api.submitPrediction.mockResolvedValue({
    id: "prediction-1",
    userId: fanUser.id,
    matchId: "demo",
    inningsId: "innings-1",
    overNumber: 1,
    bucket: "SIX_TO_TEN",
    actualRuns: null,
    pointsAwarded: 0,
    status: "PENDING",
    createdAt: "2026-12-27T08:00:00.000Z",
    settledAt: null,
  });
  harness.api.getLeaderboard.mockResolvedValue({ matchId: "demo", leaderboard: [] });
  harness.api.chatHistory.mockResolvedValue({
    messages: [],
    pagination: { limit: 100, offset: 0 },
  });
  harness.api.sendChat.mockResolvedValue(chatFixture);
  harness.api.ask.mockResolvedValue("R. Sharma is the current top scorer.");
  harness.api.simulation.mockResolvedValue({
    id: "demo",
    simulationStatus: "PAUSED",
    currentCycleNumber: 1,
    currentInningsNumber: 1,
    nextSeq: 4,
  });
});

describe("authentication flows", () => {
  it("shows and prefills the assignment admin credentials in development", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_DEMO_ADMIN_EMAIL", "admin@gmail.com");
    vi.stubEnv("VITE_DEMO_ADMIN_PASSWORD", "admin1234");
    const user = userEvent.setup();
    renderAt("/login");

    const credentials = screen.getByRole("complementary", {
      name: "Assignment admin credentials",
    });
    expect(within(credentials).getByText("admin@gmail.com")).toBeInTheDocument();
    expect(within(credentials).getByText("admin1234")).toBeInTheDocument();
    await user.click(within(credentials).getByRole("button", { name: "Fill login form" }));
    expect(screen.getByLabelText("Email address")).toHaveValue("admin@gmail.com");
    expect(screen.getByLabelText("Password")).toHaveValue("admin1234");
  });

  it("does not expose assignment credentials in production builds", () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("VITE_DEMO_ADMIN_EMAIL", "admin@gmail.com");
    vi.stubEnv("VITE_DEMO_ADMIN_PASSWORD", "admin1234");
    renderAt("/login");
    expect(screen.queryByRole("complementary", {
      name: "Assignment admin credentials",
    })).not.toBeInTheDocument();
  });

  it("logs in against the API and persists its JWT session", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await user.type(screen.getByLabelText("Email address"), "asha@example.com");
    await user.type(screen.getByLabelText("Password"), "strong-pass-1");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("heading", { name: "Match centre" })).toBeInTheDocument();
    expect(harness.api.authLogin).toHaveBeenCalledWith({
      email: "asha@example.com",
      password: "strong-pass-1",
    });
    expect(JSON.parse(window.localStorage.getItem(AUTH_STORAGE_KEY) ?? "{}")).toMatchObject({
      token: "fan-token",
      user: { id: fanUser.id, role: "FAN" },
    });
  });

  it("creates a FAN account through the signup contract", async () => {
    const user = userEvent.setup();
    renderAt("/signup");
    await user.type(screen.getByLabelText("Your name"), "Asha Fan");
    await user.type(screen.getByLabelText("Email address"), "asha@example.com");
    await user.type(screen.getByLabelText("Password"), "strong-pass-1");
    await user.click(screen.getByRole("button", { name: /create fan account/i }));

    expect(await screen.findByRole("heading", { name: "Match centre" })).toBeInTheDocument();
    expect(harness.api.authSignup).toHaveBeenCalledWith({
      name: "Asha Fan",
      email: "asha@example.com",
      password: "strong-pass-1",
    });
    expect(JSON.parse(window.localStorage.getItem(AUTH_STORAGE_KEY) ?? "{}").user.role).toBe("FAN");
  });

  it("restores a persisted session and clears it when backend validation fails", async () => {
    persistSession(fanUser);
    harness.api.authMe.mockRejectedValueOnce(apiError(401, "Invalid or expired authentication token"));
    renderAt("/");

    expect(await screen.findByRole("link", { name: /join the fans/i })).toBeInTheDocument();
    expect(window.localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    expect(harness.api.authMe).toHaveBeenCalledTimes(1);
  });
});

describe("match centre integrations", () => {
  it("renders backend scoreboard totals and chronological ball history", async () => {
    harness.api.getBalls.mockResolvedValueOnce([
      makeBall(1, { ballNumber: 1 }),
      makeBall(2, { overNumber: 2, ballNumber: 1 }),
    ]);
    renderAt("/");
    expect(await screen.findByLabelText("10 runs for 1 wickets")).toBeInTheDocument();
    expect(screen.getByText(/0\.3/)).toBeInTheDocument();
    expect(screen.getByText("India vs Australia")).toBeInTheDocument();
    const feed = screen.getByRole("list", { name: "Deliveries in sequence order" });
    expect(within(feed).getByText("0.1")).toBeInTheDocument();
    expect(within(feed).getByText("1.1")).toBeInTheDocument();
    expect(harness.api.getBalls).toHaveBeenCalledWith("demo", 0);
  });

  it("keeps predictions, fan chat, and leaderboard together in the sidebar", async () => {
    renderAt("/");
    const sidebar = await screen.findByRole("complementary", {
      name: "Match predictions, fan chat, and leaderboard",
    });
    expect(within(sidebar).getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent))
      .toEqual(["Predict the over", "Fan chat", "Top of the table"]);
  });

  it("deduplicates live balls, applies separate commentary, and accepts leaderboard updates", async () => {
    renderAt("/");
    await screen.findByLabelText("10 runs for 1 wickets");
    await waitFor(() => expect(harness.socket.handlers).not.toBeNull());
    const handlers = harness.socket.handlers;
    if (!handlers) throw new Error("The match socket handlers were not registered.");
    const event: BallEvent = {
      type: "ball",
      matchId: "demo",
      seq: 2,
      ball: makeBall(2, { ballNumber: 2, batterRuns: 0, totalRuns: 0 }),
    };

    act(() => {
      handlers.onBall(event);
      handlers.onBall(event);
      handlers.onCommentary({
        matchId: "demo",
        seq: 2,
        commentary: "A careful defensive stroke.",
      });
      handlers.onLeaderboard({
        matchId: "demo",
        leaderboard: leaderboardFixture,
      });
    });

    const feed = screen.getByRole("list", { name: "Deliveries in sequence order" });
    await waitFor(() => {
      expect(within(feed).getAllByRole("listitem")).toHaveLength(2);
    });
    expect(await within(feed).findByText("A careful defensive stroke.")).toBeInTheDocument();
    expect(await screen.findByText("Ravi")).toBeInTheDocument();
  });

  it("submits one selected prediction and keeps the successful choice locked", async () => {
    persistSession(fanUser);
    const user = userEvent.setup();
    renderAt("/");
    await screen.findByLabelText("10 runs for 1 wickets");
    await user.click(screen.getByRole("radio", { name: "A good one, 6–10 runs" }));
    await user.click(screen.getByRole("button", { name: /lock in prediction/i }));

    expect(await screen.findByText("Your prediction is locked")).toBeInTheDocument();
    expect(harness.api.submitPrediction).toHaveBeenCalledWith("demo", {
      innings: 1,
      over: 2,
      bucket: "SIX_TO_TEN",
    });
    expect(window.localStorage.getItem("krikbuzz-prediction:fan-1:innings-1:2")).not.toBeNull();
  });

  it("shows moderation feedback and does not clear rejected chat text", async () => {
    persistSession(fanUser);
    harness.api.sendChat.mockRejectedValueOnce(apiError(422, "Message was rejected by moderation"));
    const user = userEvent.setup();
    renderAt("/");
    await screen.findByLabelText("10 runs for 1 wickets");
    await user.type(screen.getByLabelText("Write a fan chat message"), "A message to review");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Message was rejected by moderation");
    expect(screen.getByLabelText("Write a fan chat message")).toHaveValue("A message to review");
    expect(harness.api.sendChat).toHaveBeenCalledWith("demo", "A message to review");
  });

  it("submits Ask the Match questions and renders the backend answer", async () => {
    const user = userEvent.setup();
    renderAt("/");
    await screen.findByLabelText("10 runs for 1 wickets");
    await user.type(screen.getByLabelText("Ask a question about this match"), "Who is the top scorer?");
    await user.click(screen.getByRole("button", { name: /^ask$/i }));

    expect(await screen.findByRole("status")).toHaveTextContent("R. Sharma is the current top scorer.");
    expect(harness.api.ask).toHaveBeenCalledWith("demo", "Who is the top scorer?");
  });

  it("keeps FAN-only prediction and chat controls hidden from ADMIN users", async () => {
    persistSession(adminUser);
    harness.api.authMe.mockResolvedValue(adminUser);
    renderAt("/");

    expect(await screen.findByText("Predictions are a FAN feature.")).toBeInTheDocument();
    expect(screen.getByText("Chat is available to FAN accounts.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Write a fan chat message")).not.toBeInTheDocument();
  });
});

describe("admin controls", () => {
  it("redirects fans away from controls and lets admins submit the exact action contract", async () => {
    persistSession(fanUser);
    const user = userEvent.setup();
    const fanView = renderAt("/admin");
    expect(await screen.findByRole("heading", { name: "Match centre" })).toBeInTheDocument();
    expect(screen.queryByText("Simulation controls")).not.toBeInTheDocument();
    fanView.unmount();

    window.localStorage.clear();
    persistSession(adminUser);
    harness.api.authMe.mockResolvedValue(adminUser);
    renderAt("/admin");
    await screen.findByText("Current status");
    await user.click(screen.getByRole("button", { name: /^pause$/i }));

    expect(await screen.findByText("Simulation is now paused.")).toBeInTheDocument();
    expect(harness.api.simulation).toHaveBeenCalledWith("demo", "PAUSE");
  });
});
