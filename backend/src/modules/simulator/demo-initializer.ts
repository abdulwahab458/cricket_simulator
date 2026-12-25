import { prisma } from "../../config/database.js";
import { seedDemoMatch } from "./demo-seed.js";

export const DEMO_MATCH_ID = "demo";

export async function initializeDemoMatchIfMissing(): Promise<void> {
  const existing = await prisma.match.findUnique({
    where: { id: DEMO_MATCH_ID },
    select: { id: true },
  });
  if (existing) {
    return;
  }
  await seedDemoMatch();
}
