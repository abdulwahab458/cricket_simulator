import { prisma } from "../src/config/database.js";
import { seedAdminUser } from "../src/modules/auth/admin.seed.js";

async function main(): Promise<void> {
  try {
    const password = process.env.ADMIN_PASSWORD;
    if (!password) {
      throw new Error("Set ADMIN_PASSWORD before running the admin seed.");
    }

    const user = await seedAdminUser(password);
    console.log(`Seeded admin account ${user.email} (${user.role}).`);
  } catch (error: unknown) {
    console.error("Failed to seed admin account:", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await main();
