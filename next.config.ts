import type { NextConfig } from "next";
import { BADGE_POLICY, securityHeaders } from "./lib/headers.ts";

const treeSitterFiles = [
  "./node_modules/web-tree-sitter/tree-sitter.cjs",
  "./node_modules/web-tree-sitter/tree-sitter.wasm",
  "./node_modules/tree-sitter-wasms/out/*.wasm",
  "./node_modules/@repomix/tree-sitter-wasms/out/tree-sitter-swift.wasm",
];

const nextConfig: NextConfig = {
  devIndicators: false, // its button covers the map key
  agentRules: false, // the dev server would add a file of its own to the project
  poweredByHeader: false,
  // The last rule for a header wins, also over a header that a route sets itself.
  headers: async () => [
    { source: "/:path*", headers: securityHeaders(process.env.NODE_ENV === "development") },
    { source: "/badge/:path*", headers: [{ key: "Content-Security-Policy", value: BADGE_POLICY }] },
  ],

  // Tree-sitter's files are opened by path, so Next.js can't tell they're needed. Without this
  // they'd be missing on Vercel, and the live site would quietly fall back to regex.
  outputFileTracingIncludes: {
    "/api/analyze": treeSitterFiles,
    // These routes make the map too, when no server has it in memory yet.
    "/picture/**": treeSitterFiles,
    "/api/names": treeSitterFiles,
    "/api/purposes": treeSitterFiles,
    "/api/explain": treeSitterFiles,
    "/api/ask": treeSitterFiles,
  },
  turbopack: {
    resolveAlias: Object.fromEntries(
      ["fs", "fs/promises", "module", "path", "url"].map((name) => [name, { browser: "./lib/empty.ts" }]),
    ),
  },
};

export default nextConfig;
