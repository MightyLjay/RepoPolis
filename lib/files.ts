// Rules for which files become buildings in the city.
import type { SourceFile } from "./types.ts";

export const LIMITS = {
  /** Biggest single file to read. Bigger files are usually generated or data. */
  maxFileBytes: 1_000_000,
  /** Most files mapped per repo. Beyond this the map is marked truncated. */
  maxFiles: 5_000,
  /** Media has its own limit, so a folder full of photos can't crowd out the code. */
  maxMediaFiles: 2_000,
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

/** Files shown as small buildings. Only their names and sizes are used: they're never opened. */
const MEDIA_EXT: Record<string, string> = {
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", avif: "image", svg: "image", ico: "image", bmp: "image",
  ai: "image", psd: "image", sketch: "image", fig: "image", xcf: "image", eps: "image", // design files
  mp4: "video", mov: "video", webm: "video",
  mp3: "audio", wav: "audio", ogg: "audio",
  woff: "font", woff2: "font", ttf: "font", otf: "font", eot: "font",
};

export const MEDIA_EXTENSIONS = Object.keys(MEDIA_EXT);

/** "image", "video", "audio" or "font", or undefined when the file isn't media. */
export function mediaKind(path: string): string | undefined {
  return MEDIA_EXT[path.slice(path.lastIndexOf(".") + 1).toLowerCase()];
}

const BINARY_EXT = new Set([
  "tiff", "svgz", "avi", "pdf", "zip", "gz", "tgz", "rar", "7z", "jar", "war", "class",
  "so", "dll", "dylib", "exe", "bin", "wasm", "pyc",
  "lockb", "sqlite", "db", "map", "min.js",
]);

/** True when a path should not be on the map at all. */
export function shouldSkip(path: string, size: number): boolean {
  const parts = path.split("/");
  const fileName = parts[parts.length - 1];
  if (SKIP_FILES.has(fileName)) return true;
  if (parts.slice(0, -1).some((p) => SKIP_FOLDERS.has(p))) return true;
  if (mediaKind(path)) return false; // any size is fine, because media is never opened
  if (size > LIMITS.maxFileBytes) return true;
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

/** Counts files against the limits. Returns false for a file that doesn't fit anymore. */
export function createFileLimit(): (path: string) => boolean {
  let code = LIMITS.maxFiles;
  let media = LIMITS.maxMediaFiles;
  return (path) => (mediaKind(path) ? media-- > 0 : code-- > 0);
}

/** A file from the repo. `data` is left empty for media. */
export interface RawFile {
  path: string;
  data: Uint8Array;
  size: number;
}

/** Turns raw files into text files, applying the skip rules and the file limits. */
export function toSourceFiles(entries: RawFile[]): {
  files: SourceFile[];
  skipped: number;
  truncated: boolean;
} {
  const decoder = new TextDecoder(); // works in Node and in the browser
  const files: SourceFile[] = [];
  const fits = createFileLimit();
  let skipped = 0;
  let truncated = false;
  for (const e of entries) {
    if (shouldSkip(e.path, e.size) || looksBinary(e.data)) {
      skipped++;
      continue;
    }
    if (!fits(e.path)) {
      truncated = true;
      skipped++;
      continue;
    }
    files.push({ path: e.path, content: decoder.decode(e.data), bytes: e.size });
  }
  return { files, skipped, truncated };
}
