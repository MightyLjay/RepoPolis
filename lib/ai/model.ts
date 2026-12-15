// The only file that knows which AI company we use. To switch, install another provider of the
// Vercel AI SDK and return its model here.
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

/** null when no key is set. Everything else keeps working, with answers made from names in the map. */
export function aiModel(): LanguageModel | null {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) return null;
  const google = createGoogleGenerativeAI({ apiKey, baseURL: process.env.GOOGLE_GENERATIVE_AI_BASE_URL || undefined });
  return google(process.env.AI_MODEL || "gemini-flash-latest");
}
