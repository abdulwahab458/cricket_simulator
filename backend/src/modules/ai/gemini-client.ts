import { z } from "zod";
import { env } from "../../config/env.js";

export const GEMINI_MODEL = "gemini-3.8-flash";
const GEMINI_TIMEOUT_MS = 8_000;

const providerResponseSchema = z.object({
  candidates: z.array(
    z.object({
      content: z.object({
        parts: z.array(z.object({ text: z.string().optional() })).optional(),
      }).optional(),
    }),
  ).optional(),
});

export class GeminiUnavailableError extends Error {
  constructor() {
    super("Gemini is temporarily unavailable");
    this.name = "GeminiUnavailableError";
  }
}

export type GeminiGenerationRequest = {
  systemInstruction: string;
  userContent: string;
  responseMimeType?: "application/json";
};

export type GeminiClientOptions = {
  fetcher?: typeof fetch;
  apiKey?: string | null;
  timeoutMs?: number;
};

export async function generateGeminiContent(
  request: GeminiGenerationRequest,
  options: GeminiClientOptions = {},
): Promise<string> {
  const apiKey = options.apiKey === undefined
    ? env.GEMINI_API_KEY ?? null
    : options.apiKey;
  if (!apiKey) {
    console.error("Gemini request unavailable: API key is not configured");
    throw new GeminiUnavailableError();
  }

  const url = new URL(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
  );
  url.searchParams.set("key", apiKey);

  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(options.timeoutMs ?? GEMINI_TIMEOUT_MS),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: request.systemInstruction }],
        },
        contents: [{ role: "user", parts: [{ text: request.userContent }] }],
        ...(request.responseMimeType
          ? { generationConfig: { responseMimeType: request.responseMimeType } }
          : {}),
      }),
    });
  } catch (error: unknown) {
    const category =
      error instanceof Error && error.name === "TimeoutError"
        ? "timeout"
        : "request";
    console.error(`Gemini ${category} failed`);
    throw new GeminiUnavailableError();
  }

  if (!response.ok) {
    console.error("Gemini request failed", { status: response.status });
    throw new GeminiUnavailableError();
  }

  let responseBody: unknown;
  try {
    responseBody = await response.json();
  } catch {
    console.error("Gemini returned an invalid provider response");
    throw new GeminiUnavailableError();
  }

  const parsed = providerResponseSchema.safeParse(responseBody);
  const text = parsed.success
    ? parsed.data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text)
        .find((part): part is string => typeof part === "string")
    : undefined;
  if (!text) {
    console.error("Gemini response did not contain generated text");
    throw new GeminiUnavailableError();
  }
  return text;
}
