import { describe, expect, it } from "vitest";
import { applyBallEvent, applyCommentary, getNextPredictionOver, mergeBallFeed, mergeChatMessages } from "./live-data";
import { chatFixture, makeBall, matchFixture } from "../test/fixtures";

describe("live match data", () => {
  it("orders deliveries by sequence and ignores duplicate sequences", () => {
    const feed = mergeBallFeed([makeBall(2)], makeBall(1));
    const withDuplicate = mergeBallFeed(feed, makeBall(2, { totalRuns: 6 }));
    expect(withDuplicate.map((ball) => ball.seq)).toEqual([1, 2]);
    expect(withDuplicate[1]?.totalRuns).toBe(6);
  });

  it("limits the feed to recent balls without changing the order", () => {
    const feed = Array.from({ length: 90 }, (_, index) => makeBall(index + 1))
      .reduce<ReturnType<typeof mergeBallFeed>>((current, ball) => mergeBallFeed(current, ball), []);
    expect(feed).toHaveLength(80);
    expect(feed[0]?.seq).toBe(11);
    expect(feed.at(-1)?.seq).toBe(90);
  });

  it("filters ball events for other matches and decorates a delivery with later commentary", () => {
    const initial = [makeBall(3)];
    expect(applyBallEvent(initial, {
      type: "ball",
      matchId: "other",
      seq: 4,
      ball: makeBall(4),
    }, "demo")).toBe(initial);

    const eventFeed = applyBallEvent(initial, {
      type: "ball",
      matchId: "demo",
      seq: 4,
      ball: makeBall(4),
    }, "demo");
    const decorated = applyCommentary(eventFeed, 4, "Driven through the covers.");
    expect(decorated.at(-1)?.commentary).toBe("Driven through the covers.");
    expect(applyCommentary(decorated, 99, "No matching delivery.")).toBe(decorated);
  });

  it("uses the active innings delivery identity to find the next eligible over", () => {
    const innings = matchFixture.innings[0];
    if (!innings) throw new Error("Fixture must contain an active innings.");
    expect(getNextPredictionOver({ ...innings, legalBalls: 0 }, undefined)).toBe(1);
    expect(getNextPredictionOver({ ...innings, legalBalls: 0 }, makeBall(1))).toBe(2);
    expect(getNextPredictionOver({ ...innings, legalBalls: 3 }, makeBall(1))).toBe(2);
    expect(getNextPredictionOver({ ...innings, legalBalls: 6 }, makeBall(6, { overNumber: 1 }))).toBe(2);
    expect(getNextPredictionOver({ ...innings, legalBalls: 6 }, makeBall(7, {
      overNumber: 2,
      isLegal: false,
      extraType: "WIDE",
    }))).toBe(3);
  });

  it("merges approved chat messages chronologically and excludes unapproved messages", () => {
    const older = { ...chatFixture, id: "older", createdAt: "2026-12-27T08:00:00.000Z" };
    const blocked = { ...chatFixture, id: "blocked", moderationStatus: "BLOCKED" as const };
    const messages = mergeChatMessages([chatFixture], [blocked, older, chatFixture]);
    expect(messages.map((message) => message.id)).toEqual(["older", "message-1"]);
  });
});
