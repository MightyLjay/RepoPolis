const treeSitterFiles = ["./node_modules/web-tree-sitter/*.wasm", "./node_modules/tree-sitter-wasms/out/*.wasm", "./node_modules/@repomix/tree-sitter-wasms/out/tree-sitter-swift.wasm"];

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false, // its button covers the map key

  // Keep the tree-sitter packages out of the bundle so they can find their .wasm files on disk.
  serverExternalPackages: ["web-tree-sitter", "tree-sitter-wasms"],
  // The .wasm files are opened by path, so Next.js can't tell they're needed. Without this
  // they'd be missing on Vercel, and the live site would quietly fall back to regex.
  outputFileTracingIncludes: {
    "/api/analyze": treeSitterFiles,
    // These routes make the map too, when no server has it in memory yet.
    "/picture/**": treeSitterFiles,
    "/api/names": treeSitterFiles,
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
