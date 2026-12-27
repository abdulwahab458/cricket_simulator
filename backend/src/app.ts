import cors from "cors";
import express, { type ErrorRequestHandler, type Router } from "express";
import { ZodError } from "zod";
import authRouter from "./modules/auth/auth.routes.js";
import adminRouter from "./modules/auth/admin.routes.js";
import matchesRouter from "./modules/matches/matches.routes.js";
import predictionsRouter from "./modules/predictions/predictions.routes.js";
import leaderboardRouter from "./modules/leaderboard/leaderboard.routes.js";
import chatRouter from "./modules/chat/chat.routes.js";
import askRouter from "./modules/ai/ask.routes.js";
import simulationRouter from "./modules/simulator/simulation.routes.js";
import { HttpError } from "./utils/http-error.js";

export function createApp(
  matchesRoutes: Router = matchesRouter,
  predictionsRoutes: Router = predictionsRouter,
  leaderboardRoutes: Router = leaderboardRouter,
  chatRoutes: Router = chatRouter,
  askRoutes: Router = askRouter,
) {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/matches", matchesRoutes);
  app.use("/api/matches", predictionsRoutes);
  app.use("/api/matches", leaderboardRoutes);
  app.use("/api/matches", chatRoutes);
  app.use("/api/matches", askRoutes);
  app.use("/api/matches", simulationRouter);
  app.use("/api", adminRouter);

  app.use((_req, _res, next) => {
    next(new HttpError("Not found", 404));
  });

  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof ZodError) {
      res.status(400).json({
        status: "error",
        message: "Validation failed",
        issues: error.issues,
      });
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ status: "error", message: error.message });
      return;
    }

    console.error("Unhandled request error:", error);
    res.status(500).json({ status: "error", message: "Internal server error" });
  };

  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
