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
  /** Most files to remember by name only, in case a page links to them. */
  maxLeftOut: 20_000,
};

/** Made by tools. Nothing in them says anything about the project, so we don't even look inside. */
const TOOL_FOLDERS = new Set([
  "node_modules", ".git", ".next", ".nuxt", ".svelte-kit", "coverage",
  "__pycache__", ".venv", "venv", "env", "target", ".gradle", ".idea", ".vscode",
  "Pods", ".dart_tool", ".turbo", ".cache", "storybook-static",
]);

/** Finished versions of the project. */
const BUILT_FOLDERS = new Set(["dist", "build", "out"]);
/** Copies of other people's code. */
const COPIED_FOLDERS = new Set(["vendor", "bower_components"]);

/**
 * What to do with a folder: read its files, remember only their names, or stay out.
 * Pages often use files from a "names" folder, like vendor/jquery.min.js, and those still get a building.
 * `built` means the finished version is all there is, so it counts as the project itself.
 */
export function folderRule(path: string, built = false): "read" | "names" | "never" {
  const parts = path.split("/");
  if (parts.some((p) => TOOL_FOLDERS.has(p))) return "never";
  return parts.some((p) => COPIED_FOLDERS.has(p) || (!built && BUILT_FOLDERS.has(p))) ? "names" : "read";
}

/** A file we don't read, remembered by name in case a page links to it. */
export interface LeftOut {
  path: string;
  size: number;
}

const LINKABLE = /\.(html?|css|m?js|pdf|docx?|xlsx?|pptx?|epub|zip)$/i;

/** True for the kinds of files a web page links to. */
export const canBeLinked = (path: string) => LINKABLE.test(path) || mediaKind(path) !== undefined;

const CODE = /\.(html?|s?css|less|[cm]?[jt]sx?|vue|svelte|astro|py|go|java|kts?|scala|rs|rb|cs?|h|cpp|cc|php|swift|dart)$/i;

/** Some repos hold only a finished website, in a folder like "dist". Leaving that out would leave an empty map. */
export function isOnlyABuild(files: { path: string }[], leftOut: LeftOut[]): boolean {
  return leftOut.some((f) => /^(dist|build|out)\/index\.html?$/i.test(f.path)) && !files.some((f) => CODE.test(f.path));
}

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

/** True for files we don't read: images and other media, and the ones that are only here because a page links to them. */
export const isUnread = (file: { path: string; unread?: boolean }) => !!file.unread || mediaKind(file.path) !== undefined;

/** True when a file should not be read. It can still get on the map by name, when a page links to it. */
export function shouldSkip(path: string, size: number, built = false): boolean {
  const slash = path.lastIndexOf("/");
  const fileName = path.slice(slash + 1);
  if (SKIP_FILES.has(fileName)) return true;
  if (slash > 0 && folderRule(path.slice(0, slash), built) !== "read") return true;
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
export function toSourceFiles(entries: RawFile[], built = false): {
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
    if (shouldSkip(e.path, e.size, built) || looksBinary(e.data)) {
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
