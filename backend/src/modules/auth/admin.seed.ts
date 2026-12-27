import { z } from "zod";
import { prisma } from "../../config/database.js";
import { hashPassword } from "./auth.helpers.js";

const ADMIN_EMAIL = "admin@gmail.com";
const ADMIN_NAME = "Admin";
const passwordSchema = z.string().min(8).max(128);

export async function seedAdminUser(password: string) {
  const validatedPassword = passwordSchema.parse(password);
  const passwordHash = await hashPassword(validatedPassword);

  return prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: {
      name: ADMIN_NAME,
      passwordHash,
      role: "ADMIN",
    },
    create: {
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      passwordHash,
      role: "ADMIN",
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });
}
