import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceBatterState,
  calculateScore,
  chooseOutcome,
  getDeliveryPosition,
  getCycleResult,
  getInningsEndReason,
  getOvers,
  getRunRate,
  initialBatterState,
  nextInnings,
  OUTCOME_WEIGHTS,
  selectNextBowler,
  statusAfterAction,
} from "./simulation.rules.js";
import { HttpError } from "../../utils/http-error.js";

function queuedRandom(...values: number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index];
    index += 1;
    if (value === undefined) {
      throw new Error("No deterministic random value remains.");
    }
    return value;
  };
}

test("weighted delivery probabilities total 100 and favor common outcomes", () => {
  assert.equal(Object.values(OUTCOME_WEIGHTS).reduce((sum, weight) => sum + weight, 0), 100);
  assert.ok(OUTCOME_WEIGHTS.DOT > OUTCOME_WEIGHTS.SIX);
  assert.ok(OUTCOME_WEIGHTS.SINGLE > OUTCOME_WEIGHTS.WICKET);
});

test("generates legal batter scoring outcomes", () => {
  assert.equal(chooseOutcome(() => 0).batterRuns, 0);
  assert.equal(chooseOutcome(() => 0.36).batterRuns, 1);
  assert.equal(chooseOutcome(() => 0.73).batterRuns, 4);
  assert.equal(chooseOutcome(() => 0.85).batterRuns, 6);
});

test("wide and no-ball add extras without counting as legal balls", () => {
  const wide = chooseOutcome(() => 0.95);
  const noBall = chooseOutcome(() => 0.98);
  assert.deepEqual([wide.extraType, wide.extraRuns, wide.isLegal], ["WIDE", 1, false]);
  assert.deepEqual([noBall.extraType, noBall.extraRuns, noBall.isLegal], ["NO_BALL", 1, false]);
});

test("byes and leg-byes score extras on legal deliveries", () => {
  const bye = chooseOutcome(() => 0.99);
  const legBye = chooseOutcome(() => 0.995);
  assert.deepEqual([bye.extraType, bye.extraRuns, bye.isLegal], ["BYE", 1, true]);
  assert.deepEqual([legBye.extraType, legBye.extraRuns, legBye.isLegal], ["LEG_BYE", 1, true]);
});

test("wickets include valid dismissal details and run-outs can dismiss the non-striker", () => {
  const caught = chooseOutcome(queuedRandom(0.9, 0.8, 0.2, 0.8));
  assert.deepEqual([caught.dismissalType, caught.dismissedPosition, caught.isLegal], ["CAUGHT", "striker", true]);

  const runOut = chooseOutcome(queuedRandom(0.9, 0.1, 0.2, 0.1));
  assert.deepEqual([runOut.dismissalType, runOut.dismissedPosition, runOut.batterRuns], ["RUN_OUT", "nonStriker", 1]);
});

test("sequence-independent ball positions advance only with legal balls", () => {
  assert.deepEqual(getDeliveryPosition(3), { overNumber: 1, ballNumber: 4 });
  assert.deepEqual(getDeliveryPosition(6), { overNumber: 2, ballNumber: 1 });
  assert.deepEqual(getDeliveryPosition(7), { overNumber: 2, ballNumber: 2 });
});

test("score, overs, and run rate use legal balls and persisted runs", () => {
  const score = calculateScore([
    { totalRuns: 1, extraRuns: 0, isLegal: true, dismissedPlayerId: null },
    { totalRuns: 1, extraRuns: 1, isLegal: false, dismissedPlayerId: null },
    { totalRuns: 4, extraRuns: 0, isLegal: true, dismissedPlayerId: "out" },
  ]);
  assert.deepEqual(score, { totalRuns: 6, wickets: 1, legalBalls: 2, extras: 1 });
  assert.equal(getOvers(0), "0.0");
  assert.equal(getOvers(8), "1.2");
  assert.equal(getRunRate({ ...score, legalBalls: 0 }), 0);
  assert.equal(getRunRate(score), 18);
});

test("strike changes on odd runs, with an additional end-of-over change", () => {
  const lineup = [{ id: "a", jerseyNumber: 1 }, { id: "b", jerseyNumber: 2 }];
  const initial = initialBatterState(lineup);
  const single = advanceBatterState(initial, {
    strikerId: "a",
    nonStrikerId: "b",
    ballNumber: 1,
    isLegal: true,
    batterRuns: 1,
    extraRuns: 0,
    extraType: null,
    dismissedPlayerId: null,
  }, lineup);
  assert.deepEqual([single.strikerId, single.nonStrikerId], ["b", "a"]);

  const lastBall = advanceBatterState(initial, {
    strikerId: "a",
    nonStrikerId: "b",
    ballNumber: 6,
    isLegal: true,
    batterRuns: 1,
    extraRuns: 0,
    extraType: null,
    dismissedPlayerId: null,
  }, lineup);
  assert.deepEqual([lastBall.strikerId, lastBall.nonStrikerId], ["a", "b"]);
});

test("a dismissed striker is replaced by an unused batter", () => {
  const lineup = [
    { id: "a", jerseyNumber: 1 },
    { id: "b", jerseyNumber: 2 },
    { id: "c", jerseyNumber: 3 },
  ];
  const state = advanceBatterState(initialBatterState(lineup), {
    strikerId: "a",
    nonStrikerId: "b",
    ballNumber: 1,
    isLegal: true,
    batterRuns: 0,
    extraRuns: 0,
    extraType: null,
    dismissedPlayerId: "a",
  }, lineup);
  assert.deepEqual([state.strikerId, state.nonStrikerId], ["c", "b"]);
  assert.deepEqual(state.dismissedBatterIds, ["a"]);
});

test("a run-out may dismiss the non-striker after an odd completed run", () => {
  const lineup = [
    { id: "a", jerseyNumber: 1 },
    { id: "b", jerseyNumber: 2 },
    { id: "c", jerseyNumber: 3 },
  ];
  const state = advanceBatterState(initialBatterState(lineup), {
    strikerId: "a",
    nonStrikerId: "b",
    ballNumber: 1,
    isLegal: true,
    batterRuns: 1,
    extraRuns: 0,
    extraType: null,
    dismissedPlayerId: "b",
  }, lineup);
  assert.deepEqual([state.strikerId, state.nonStrikerId], ["c", "a"]);
});

test("innings end on ten wickets, 20 overs, or a successful chase", () => {
  const score = { totalRuns: 12, wickets: 0, legalBalls: 4, extras: 0 };
  assert.equal(getInningsEndReason({ ...score, wickets: 10 }, null), "ALL_OUT");
  assert.equal(getInningsEndReason({ ...score, legalBalls: 120 }, null), "OVERS_COMPLETE");
  assert.equal(getInningsEndReason({ ...score, totalRuns: 20 }, 20), "TARGET_REACHED");
  assert.equal(getInningsEndReason(score, 20), null);
});

test("innings and cycle transitions preserve teams and set a chase target", () => {
  assert.deepEqual(
    nextInnings({
      cycleNumber: 1,
      inningsNumber: 1,
      battingTeamId: "india",
      bowlingTeamId: "australia",
      totalRuns: 150,
    }),
    {
      cycleNumber: 1,
      inningsNumber: 2,
      battingTeamId: "australia",
      bowlingTeamId: "india",
      targetRuns: 151,
    },
  );
  assert.deepEqual(
    nextInnings({
      cycleNumber: 1,
      inningsNumber: 2,
      battingTeamId: "australia",
      bowlingTeamId: "india",
      totalRuns: 120,
    }),
    {
      cycleNumber: 2,
      inningsNumber: 1,
      battingTeamId: "australia",
      bowlingTeamId: "india",
      targetRuns: null,
    },
  );
});

test("completed cycles produce a winner or tie", () => {
  assert.deepEqual(getCycleResult(150, 151, "india", "australia"), {
    winnerTeamId: "australia",
    tied: false,
  });
  assert.deepEqual(getCycleResult(150, 149, "india", "australia"), {
    winnerTeamId: "india",
    tied: false,
  });
  assert.deepEqual(getCycleResult(150, 150, "india", "australia"), {
    winnerTeamId: null,
    tied: true,
  });
});

test("next-over bowler selection avoids consecutive overs and four-over limits", () => {
  const bowlers = [
    { id: "a", jerseyNumber: 1 },
    { id: "b", jerseyNumber: 2 },
    { id: "c", jerseyNumber: 3 },
  ];
  assert.equal(selectNextBowler(bowlers, new Map([["a", 1]]), "a", () => 0), "b");
  assert.equal(selectNextBowler(bowlers, new Map([["a", 4], ["b", 4]]), "b", () => 0), "c");
  assert.throws(
    () => selectNextBowler([{ id: "a", jerseyNumber: 1 }], new Map(), "a"),
    /No eligible bowler/,
  );
});

test("simulation controls enforce status transitions and restart always runs", () => {
  assert.equal(statusAfterAction("STOPPED", "START"), "RUNNING");
  assert.equal(statusAfterAction("RUNNING", "PAUSE"), "PAUSED");
  assert.equal(statusAfterAction("PAUSED", "RESUME"), "RUNNING");
  assert.equal(statusAfterAction("STOPPED", "RESTART"), "RUNNING");
  assert.throws(
    () => statusAfterAction("PAUSED", "START"),
    (error: unknown) => error instanceof HttpError && error.statusCode === 409,
  );
});
