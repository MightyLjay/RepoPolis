/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the tree-sitter packages out of the bundle so they can find their .wasm files on disk.
  serverExternalPackages: ["web-tree-sitter", "tree-sitter-wasms"],
};

export default nextConfig;
