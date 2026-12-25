import type { RequestHandler } from "express";
import { listMatches } from "./matches.service.js";

export const getMatches: RequestHandler = async (_req, res) => {
  const matches = await listMatches();
  res.status(200).json({ matches });
};
