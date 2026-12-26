import type { RequestHandler } from "express";
import { changeSimulationStatus } from "./simulation.controls.js";
import { simulationLoop } from "./simulation.runtime.js";
import type { SimulationAction } from "./simulation.rules.js";

type ChangeStatus = typeof changeSimulationStatus;

export async function executeSimulationAction(
  matchId: string,
  action: SimulationAction,
  changeStatus: ChangeStatus = changeSimulationStatus,
  loop = simulationLoop,
) {
  const shouldResumeLoopOnFailure =
    action === "RESTART" && loop.isEnabled;
  if (action === "RESTART") {
    await loop.stopAndWait();
  }

  try {
    const match = await changeStatus(matchId, action);
    if (match.simulationStatus === "RUNNING") {
      loop.start();
    } else {
      loop.stop();
    }
    return match;
  } catch (error: unknown) {
    if (shouldResumeLoopOnFailure) {
      loop.start();
    }
    throw error;
  }
}

export const simulate: RequestHandler = async (req, res) => {
  const { action } = req.body as { action: SimulationAction };
  const paramId = req.params.id;
  const matchId = Array.isArray(paramId) ? (paramId[0] ?? "") : paramId;
  const match = await executeSimulationAction(matchId, action);
  res.json({ match });
};
