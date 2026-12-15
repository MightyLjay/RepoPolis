// GET /api/ai  →  { "on": true } when an AI key is set. The page asks this before offering AI features.
import { NextResponse } from "next/server";
import { aiModel } from "../../../lib/ai/model.ts";

export const dynamic = "force-dynamic"; // ask at every visit, not once during the build

export function GET() {
  return NextResponse.json({ on: aiModel() !== null });
}
