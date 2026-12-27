import assert from "node:assert/strict";
import test from "node:test";
import {
  SimulationLoop,
  SIMULATION_INTERVAL_MS,
} from "./simulation.loop.js";

test("default simulation interval leaves margin under the three-second limit", () => {
  assert.ok(SIMULATION_INTERVAL_MS < 3000);
});

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

test("simulation loop is idempotent and never overlaps deliveries", async () => {
  let calls = 0;
  let activeCalls = 0;
  let maxActiveCalls = 0;
  let releaseFirstDelivery!: () => void;
  let firstDeliveryStarted!: () => void;
  const firstDeliveryGate = new Promise<void>((resolve) => {
    releaseFirstDelivery = resolve;
  });
  const firstDeliveryStartedSignal = new Promise<void>((resolve) => {
    firstDeliveryStarted = resolve;
  });

  const loop = new SimulationLoop(
    async () => {
      calls += 1;
      activeCalls += 1;
      maxActiveCalls = Math.max(maxActiveCalls, activeCalls);
      if (calls === 1) {
        firstDeliveryStarted();
        await firstDeliveryGate;
      }
      activeCalls -= 1;
    },
    5,
  );

  loop.start();
  loop.start();
  await firstDeliveryStartedSignal;
  loop.stop();
  loop.start();
  await delay(20);
  assert.equal(calls, 1);

  releaseFirstDelivery();
  await delay(30);
  await loop.stopAndWait();
  assert.ok(calls >= 2);
  assert.equal(maxActiveCalls, 1);
});

test("stopping the simulation loop prevents future deliveries", async () => {
  let calls = 0;
  const loop = new SimulationLoop(async () => {
    calls += 1;
  }, 5);

  loop.start();
  await delay(20);
  await loop.stopAndWait();
  const callsWhenStopped = calls;
  await delay(20);

  assert.ok(callsWhenStopped > 0);
  assert.equal(calls, callsWhenStopped);
});
