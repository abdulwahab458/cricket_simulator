import type { RequestHandler } from "express";
import { changeSimulationStatus } from "./simulation.controls.js";
import { simulationLoop } from "./simulation.runtime.js";
import type { SimulationAction } from "./simulation.rules.js";

export const simulate: RequestHandler = async (req, res) => {
  const { action } = req.body as { action: SimulationAction };
  const paramId = req.params.id;
  const matchId = Array.isArray(paramId) ? (paramId[0] ?? "") : paramId;
  const match = await changeSimulationStatus(matchId, action);
  if (match.simulationStatus === "RUNNING") {
    simulationLoop.start();
  } else {
    simulationLoop.stop();
  }
  res.json({ match });
};
