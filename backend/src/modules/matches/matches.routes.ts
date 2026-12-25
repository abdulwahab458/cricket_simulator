import { Router } from "express";
import { getMatches } from "./matches.controller.js";

const router = Router();

router.get("/", getMatches);

export default router;
