import { createServer } from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/database.js";
import { initializeDemoMatchIfMissing } from "./modules/simulator/demo-initializer.js";
import { simulationLoop } from "./modules/simulator/simulation.runtime.js";
import { createMatchSocketServer } from "./modules/sockets/match-sockets.js";
import { commentaryService } from "./modules/ai/commentary.service.js";

const server = createServer(app);
const matchSocketServer = createMatchSocketServer(server);

async function startServer(): Promise<void> {
  const abandonedCommentaries = await commentaryService.markPendingAsFailed();
  if (abandonedCommentaries > 0) {
    console.warn(
      `Marked ${abandonedCommentaries} unfinished ball commentaries as FAILED.`,
    );
  }
  await initializeDemoMatchIfMissing();
  const match = await prisma.match.findUnique({
    where: { id: "demo" },
    select: { simulationStatus: true },
  });
  if (!match) {
    throw new Error("Demo match initialization did not create the match.");
  }
  if (match.simulationStatus === "RUNNING") {
    simulationLoop.start();
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(env.PORT, () => {
      server.removeListener("error", reject);
      console.log(`Krikbuzz Live API listening on port ${env.PORT}`);
      resolve();
    });
  });
}

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}; shutting down the API and simulator.`);
  await simulationLoop.stopAndWait();
  await matchSocketServer.close();
  if (server.listening) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }
  await prisma.$disconnect();
}

process.once("SIGINT", () => {
  void shutdown("SIGINT").catch((error: unknown) => {
    console.error("Failed to shut down cleanly:", error);
    process.exitCode = 1;
  });
});
process.once("SIGTERM", () => {
  void shutdown("SIGTERM").catch((error: unknown) => {
    console.error("Failed to shut down cleanly:", error);
    process.exitCode = 1;
  });
});

void startServer().catch(async (error: unknown) => {
  console.error("Failed to start the API:", error);
  await simulationLoop.stopAndWait();
  await prisma.$disconnect();
  process.exitCode = 1;
});
