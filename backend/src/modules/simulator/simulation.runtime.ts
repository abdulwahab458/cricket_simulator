import { simulateNextDelivery } from "./simulation.engine.js";
import { SimulationLoop } from "./simulation.loop.js";

export const simulationLoop = new SimulationLoop(simulateNextDelivery);
