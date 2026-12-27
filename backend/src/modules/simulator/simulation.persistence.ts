import type { Prisma } from "../../generated/prisma/client.js";
import { HttpError } from "../../utils/http-error.js";
import { DEMO_MATCH_ID } from "./demo-initializer.js";

export async function lockDemoMatch(transaction: Prisma.TransactionClient) {
  const locked = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Match" WHERE "id" = ${DEMO_MATCH_ID} FOR UPDATE
  `;
  if (locked.length === 0) {
    throw new HttpError("Demo match is not initialized", 404);
  }

  const match = await transaction.match.findUnique({
    where: { id: DEMO_MATCH_ID },
  });
  if (!match) {
    throw new HttpError("Demo match is not initialized", 404);
  }
  return match;
}
