import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import jwt from "jsonwebtoken";
import app from "../../app.js";
import { env } from "../../config/env.js";

test("simulation controls require an admin and validate the requested action", async (context) => {
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  context.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      }),
  );

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("The test API did not bind to a TCP port.");
  }
  const endpoint = `http://127.0.0.1:${address.port}/api/matches/demo/simulate`;
  const makeToken = (role: "FAN" | "ADMIN") =>
    jwt.sign(
      {
        id: `test-${role.toLowerCase()}`,
        name: "Test user",
        email: `${role.toLowerCase()}@example.test`,
        role,
      },
      env.JWT_SECRET,
    );

  const unauthenticated = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "START" }),
  });
  assert.equal(unauthenticated.status, 401);

  const fanRequest = await fetch(endpoint, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("FAN")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ action: "START" }),
  });
  assert.equal(fanRequest.status, 403);

  const invalidAction = await fetch(endpoint, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ADMIN")}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ action: "PLAY" }),
  });
  assert.equal(invalidAction.status, 400);
});
