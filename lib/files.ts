// Rules for which files become buildings in the city.
import type { SourceFile } from "./types.ts";

export const LIMITS = {
  /** Biggest single file to read. Bigger files are usually generated or data. */
  maxFileBytes: 1_000_000,
  /** Most files mapped per repo. With more than this, we pick the ones that say the most. */
  maxFiles: 5_000,
  /** Most files to look at in a picked folder. Asking the browser for each one takes time. */
  maxFound: 20_000,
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

const SAMPLES = /(^|\/)(__)?(fixtures?|snapshots?|testdata|test-data|test_data|baselines?|golden|generated|third[-_]?party|locales?|i18n)(__)?\//i;
const AROUND_THE_CODE = /(^|\/)(__)?(tests?|specs?|e2e|examples?|samples?|demos?|benchmarks?|docs?)(__)?\/|[._-](test|spec)\.\w+$/i;

/**
 * Picks what goes on the map when a project has more files than fit. Sample files for tests leave first,
 * then tests, examples and documents. After that every folder keeps its biggest files, so none disappears.
 * React has 3,700 sample files for one test. Taking files from A to Z would show those, and not React itself.
 */
export function mostTelling<T extends { path: string; size: number }>(files: T[]): T[] {
  const media = files.filter((f) => mediaKind(f.path));
  const code = files.filter((f) => !mediaKind(f.path));
  if (code.length <= LIMITS.maxFiles && media.length <= LIMITS.maxMediaFiles) return files;
  const kept = new Set([...best(code, LIMITS.maxFiles), ...best(media, LIMITS.maxMediaFiles)]);
  return files.filter((f) => kept.has(f));
}

function best<T extends { path: string; size: number }>(files: T[], most: number): T[] {
  const inFolder = new Map<string, number>();
  return [...files]
    .sort((a, b) => b.size - a.size)
    .map((file) => {
      const folder = file.path.slice(0, file.path.lastIndexOf("/") + 1);
      const place = inFolder.get(folder) ?? 0; // 0 for the biggest file in its folder, 1 for the next
      inFolder.set(folder, place + 1);
      return { file, place, group: SAMPLES.test(file.path) ? 2 : AROUND_THE_CODE.test(file.path) ? 1 : 0 };
    })
    .sort((a, b) => a.group - b.group || a.place - b.place)
    .slice(0, most)
    .map(({ file }) => file);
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
  /** How many files didn't fit on the map. */
  tooMany: number;
} {
  const decoder = new TextDecoder(); // works in Node and in the browser
  const readable = entries.filter((e) => !shouldSkip(e.path, e.size, built) && !looksBinary(e.data));
  const kept = mostTelling(readable);
  return {
    files: kept.map((e) => ({ path: e.path, content: decoder.decode(e.data), bytes: e.size })),
    skipped: entries.length - kept.length,
    tooMany: readable.length - kept.length,
  };
}
