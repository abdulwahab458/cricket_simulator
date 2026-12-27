import assert from "node:assert/strict";
import test from "node:test";
import {
  GEMINI_MODERATION_MODEL,
  ModerationUnavailableError,
  moderateChatMessage,
} from "./chat-moderation.js";

function providerResponse(text: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
    { status, headers: { "content-type": "application/json" } },
  );
}

test("Gemini moderation uses the configured model and accepts a valid approval", async () => {
  let requestUrl = "";
  let requestBody: Record<string, unknown> | undefined;
  const result = await moderateChatMessage(
    "Great shot!",
    async (input, init) => {
      requestUrl = String(input);
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return providerResponse('{"approved":true,"reason":null}');
    },
    "test-api-key",
  );

  assert.equal(new URL(requestUrl).pathname.includes(GEMINI_MODERATION_MODEL), true);
  assert.equal(new URL(requestUrl).searchParams.get("key"), "test-api-key");
  assert.equal(result.approved, true);
  assert.equal(result.reason, null);
  assert.deepEqual(requestBody?.generationConfig, {
    responseMimeType: "application/json",
  });
  assert.equal(
    (requestBody?.contents as Array<{ parts: Array<{ text: string }> }>)[0]?.parts[0]?.text,
    "Great shot!",
  );
});

test("Gemini moderation accepts a valid rejection", async () => {
  const result = await moderateChatMessage(
    "abusive text",
    async () => providerResponse('{"approved":false,"reason":"Abusive language"}'),
    "test-api-key",
  );
  assert.deepEqual(result, {
    approved: false,
    reason: "Abusive language",
  });
});

test("malformed, missing, extra, and ambiguous moderation fields fail closed", async () => {
  const invalidResponses = [
    "not json",
    '{"reason":null}',
    '{"approved":true,"reason":"unclear"}',
    '{"approved":false,"reason":null}',
    '{"approved":true,"reason":null,"extra":"value"}',
  ];
  for (const text of invalidResponses) {
    await assert.rejects(
      moderateChatMessage(
        "message",
        async () => providerResponse(text),
        "test-api-key",
      ),
      ModerationUnavailableError,
    );
  }
});

test("Gemini timeout and unavailable responses fail closed without provider details", async () => {
  const originalConsoleError = console.error;
  const logs: unknown[][] = [];
  console.error = (...args: unknown[]) => logs.push(args);
  try {
    await assert.rejects(
      moderateChatMessage(
        "message",
        async () => {
          throw new DOMException("Timed out", "TimeoutError");
        },
        "test-api-key",
      ),
      ModerationUnavailableError,
    );
    await assert.rejects(
      moderateChatMessage(
        "message",
        async () => providerResponse("provider failure", 503),
        "test-api-key",
      ),
      ModerationUnavailableError,
    );
  } finally {
    console.error = originalConsoleError;
  }
  assert.equal(logs.length, 2);
  assert.equal(JSON.stringify(logs).includes("test-api-key"), false);
});

test("missing Gemini configuration fails closed", async () => {
  await assert.rejects(
    moderateChatMessage("message", fetch, null),
    ModerationUnavailableError,
  );
});
