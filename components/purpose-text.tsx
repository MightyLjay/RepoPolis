import type { Purpose } from "../lib/purpose.ts";

/** What a file is for. A sentence from the AI says so in front, where a long one is never cut off. */
export function PurposeText({ purpose }: { purpose?: Purpose }) {
  return <>{purpose?.by === "ai" && <><abbr className="by-ai" title="Written by AI. It can be wrong.">AI</abbr>{" "}</>}{purpose?.text}</>;
}
