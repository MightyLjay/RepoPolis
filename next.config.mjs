/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the tree-sitter packages out of the bundle so they can find their .wasm files on disk.
  serverExternalPackages: ["web-tree-sitter", "tree-sitter-wasms"],
  // The .wasm files are opened by path, so Next.js can't tell they're needed. Without this
  // they'd be missing on Vercel, and the live site would quietly fall back to regex.
  outputFileTracingIncludes: {
    "/api/analyze": ["./node_modules/web-tree-sitter/*.wasm", "./node_modules/tree-sitter-wasms/out/*.wasm"],
  },
};

export default nextConfig;
