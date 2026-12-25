import { prisma } from "../src/config/database.js";
import { seedDemoMatch } from "../src/modules/simulator/demo-seed.js";

async function main(): Promise<void> {
  try {
    await seedDemoMatch();
    console.log("Seeded the demo match, two teams, 22 players, and first innings.");
  } catch (error: unknown) {
    console.error("Failed to seed demo match:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await main();
