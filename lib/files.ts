// Rules for which files become buildings in the city.
import type { SourceFile } from "./types.ts";

export const LIMITS = {
  /** Biggest single file to read. Bigger files are usually generated or data. */
  maxFileBytes: 1_000_000,
  /** Most files mapped per repo. Beyond this the map is marked truncated. */
  maxFiles: 5_000,
  /** Biggest download accepted, compressed. */
  maxArchiveBytes: 150_000_000,
  /** Biggest repo accepted once unpacked. A tiny archive can be built to unpack into many gigabytes. */
  maxUnpackedBytes: 600_000_000,
};

const SKIP_FOLDERS = new Set([
  "node_modules", ".git", ".next", ".nuxt", ".svelte-kit", "dist", "build", "out", "coverage",
  "vendor", "__pycache__", ".venv", "venv", "env", "target", ".gradle", ".idea", ".vscode",
  "Pods", ".dart_tool", "bower_components", ".turbo", ".cache", "storybook-static",
]);

const SKIP_FILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "Cargo.lock", "poetry.lock",
  "Gemfile.lock", "composer.lock", "go.sum", "Podfile.lock", "pubspec.lock", ".DS_Store",
]);

const BINARY_EXT = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "tiff", "psd", "svgz", "mp3", "mp4", "mov",
  "wav", "ogg", "webm", "avi", "pdf", "zip", "gz", "tgz", "rar", "7z", "jar", "war", "class",
  "so", "dll", "dylib", "exe", "bin", "wasm", "woff", "woff2", "ttf", "otf", "eot", "pyc",
  "lockb", "sqlite", "db", "map", "min.js",
]);

/** True when a path should not be on the map at all. */
export function shouldSkip(path: string, size: number): boolean {
  if (size > LIMITS.maxFileBytes) return true;
  const parts = path.split("/");
  const fileName = parts[parts.length - 1];
  if (SKIP_FILES.has(fileName)) return true;
  if (parts.slice(0, -1).some((p) => SKIP_FOLDERS.has(p))) return true;
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".min.js") || lower.endsWith(".min.css") || lower.endsWith(".map")) return true;
  const dot = lower.lastIndexOf(".");
  if (dot !== -1 && BINARY_EXT.has(lower.slice(dot + 1))) return true;
  return false;
}

/** Files with a zero byte near the start are binary, whatever their name says. */
export function looksBinary(data: Uint8Array): boolean {
  const n = Math.min(data.length, 8000);
  for (let i = 0; i < n; i++) if (data[i] === 0) return true;
  return false;
}

/** Turns raw entries into text files, applying the skip rules and the file limit. */
export function toSourceFiles(entries: { path: string; data: Uint8Array }[]): {
  files: SourceFile[];
  skipped: number;
  truncated: boolean;
} {
  const decoder = new TextDecoder(); // works in Node and in the browser
  const files: SourceFile[] = [];
  let skipped = 0;
  let truncated = false;
  for (const e of entries) {
    if (shouldSkip(e.path, e.data.length) || looksBinary(e.data)) {
      skipped++;
      continue;
    }
    if (files.length >= LIMITS.maxFiles) {
      truncated = true;
      skipped++;
      continue;
    }
    files.push({ path: e.path, content: decoder.decode(e.data), bytes: e.data.length });
  }
  return { files, skipped, truncated };
}
