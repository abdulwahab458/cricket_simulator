import cors from "cors";
import express, { type ErrorRequestHandler } from "express";

class HttpError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const app = express();

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use((_req, _res, next) => {
  next(new HttpError("Not found", 404));
});

const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ status: "error", message: error.message });
    return;
  }

  console.error("Unhandled request error:", error);
  res.status(500).json({ status: "error", message: "Internal server error" });
};

app.use(errorHandler);

export default app;
