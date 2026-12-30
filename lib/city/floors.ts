// Opens a place up into floors. A folder becomes one building with a file on every floor, and the
// building of a file shows the functions inside it. No 3D code here, so it can be tested without a browser.
import { isUnread } from "../files.ts";
import type { RepoFile } from "../types.ts";
import { count, fileSize } from "../words.ts";
import { colorOf } from "./colors.ts";
import { PAVEMENT_TOP, type Building, type CityPlan } from "./layout.ts";
import { shortPath, type Sign } from "./signs.ts";

export interface Floor {
  key: string;
  name: string;
  detail: string;
  color: string;
  /** Where the floor starts, counted from the pavement, and how high it is. More lines make it higher. */
  y: number;
  h: number;
  /** How busy it looks inside, from 3 to 8 desks. 0 for an image or a font: that floor is a gallery. */
  desks: number;
  /** What a click on it leads to. "rest" stands for everything that didn't fit. */
  opens: { kind: "file" | "folder"; path: string } | { kind: "code"; from: number; to: number } | { kind: "rest"; count: number };
}

export interface OpenPlace {
  kind: "folder" | "file";
  /** The district or building that was opened. */
  index: number;
  district: number;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** The closed part under the lowest floor. */
  base: number;
  /** The top floor comes first, in the same order as the list in the panel. */
  floors: Floor[];
}

const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

/** The files of a folder, starting with the ones that most other files use. */
export function filesByUse(files: RepoFile[]): RepoFile[] {
  return [...files].sort((a, b) => b.importedBy - a.importedBy || b.lines - a.lines || a.path.localeCompare(b.path));
}

/** "app/api/ask/route.ts" in the folder "app" is "api/ask/route.ts". One folder can hold six files called route.ts. */
export function nameInFolder(path: string, folder: string, longest = 30): string {
  return shortPath(folder === "(root)" ? path : path.slice(folder.length + 1), longest);
}

/** What gets a floor in an open folder: a file, or a subfolder when there are too many files for one building. */
export interface FolderEntry {
  kind: "file" | "folder";
  path: string;
  name: string;
  detail: string;
  color: string;
  lines: number;
  /** The file itself, or everything in the subfolder. */
  files: RepoFile[];
}

const isIn = (path: string, folder: string) => folder === "(root)" || path.startsWith(`${folder}/`);

/**
 * The floors of a folder, top floor first. `folder` is the district itself or a subfolder of it.
 * Up to `most` files simply get a floor each. With more than that, every subfolder becomes one floor
 * that can be opened in turn. Otherwise a folder with 3,000 files would show 19 of them and hide the rest.
 */
export function folderEntries(plan: CityPlan, index: number, most = 20, folder = plan.districts[index].district.path): FolderEntry[] {
  const { buildings } = plan.districts[index];
  const files = filesByUse(buildings.map((i) => plan.buildings[i].file).filter((f) => isIn(f.path, folder)));
  const asFile = (file: RepoFile): FolderEntry => ({
    kind: "file",
    path: file.path,
    name: nameInFolder(file.path, folder),
    detail: isUnread(file) ? fileSize(file.bytes) : count(file.lines, "line"),
    color: colorOf(file.language),
    lines: file.lines,
    files: [file],
  });
  if (files.length <= most) return files.map(asFile);

  // "src" that holds nothing but "src/flask" says nothing, so look inside the folder they all share.
  const shared = sharedFolder(files.map((f) => f.path));
  const direct: RepoFile[] = [];
  const groups = new Map<string, RepoFile[]>();
  for (const file of files) {
    const rest = file.path.slice(shared.length);
    const slash = rest.indexOf("/");
    if (slash < 0) direct.push(file);
    else groups.set(rest.slice(0, slash), [...(groups.get(rest.slice(0, slash)) ?? []), file]);
  }
  const folders = [...groups.values()].filter((inside) => inside.length > 1).map((inside): FolderEntry => {
    const path = sharedFolder(inside.map((f) => f.path)).slice(0, -1);
    return { kind: "folder", path, name: `${nameInFolder(path, folder)}/`, detail: count(inside.length, "file"), color: colorOf(mainLanguage(inside)), lines: inside.reduce((sum, f) => sum + f.lines, 0), files: inside };
  });
  folders.sort((a, b) => b.files.length - a.files.length || a.path.localeCompare(b.path));
  const loose = [...direct, ...[...groups.values()].filter((inside) => inside.length === 1).flat()];
  return [...folders, ...filesByUse(loose).map(asFile)];
}

/** "src/flask/" for src/flask/app.py and src/flask/json/tag.py, and "" when they share nothing. */
function sharedFolder(paths: string[]): string {
  let shared = paths[0].slice(0, paths[0].lastIndexOf("/") + 1);
  for (const path of paths) while (!path.startsWith(shared)) shared = shared.slice(0, shared.lastIndexOf("/", shared.length - 2) + 1);
  return shared;
}

function mainLanguage(files: RepoFile[]): string {
  const counts = new Map<string, number>();
  for (const f of files) counts.set(f.language, (counts.get(f.language) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * The folders to open one after another, from the district down to where this file or folder has a floor.
 * Used to go up one level, and to open a file's folder at the right level.
 */
export function levelsTo(plan: CityPlan, index: number, path: string, most = 20): string[] {
  const levels = [plan.districts[index].district.path];
  for (;;) {
    const next = folderEntries(plan, index, most, levels[levels.length - 1]).find((e) => e.kind === "folder" && (path === e.path || path.startsWith(`${e.path}/`)));
    if (!next) return levels;
    levels.push(next.path);
    if (next.path === path) return levels;
  }
}

export function openFolder(plan: CityPlan, index: number, most = 20, folder?: string): OpenPlace {
  const { rect } = plan.districts[index];
  const entries = folderEntries(plan, index, most, folder);
  const shown = entries.length > most ? entries.slice(0, most - 1) : entries;
  const floors = shown.map((e): Unplaced => ({
    key: e.path,
    name: e.name,
    detail: e.detail,
    color: e.color,
    h: floorHeight(e.lines),
    desks: e.kind === "folder" ? 8 : isUnread(e.files[0]) ? 0 : clamp(2 + (e.files[0].symbols?.length ?? 1), 3, 8),
    opens: { kind: e.kind, path: e.path },
  }));
  const left = entries.slice(shown.length).reduce((sum, e) => sum + e.files.length, 0);
  if (left) floors.push(restOf(left, "file"));
  // Never wider than its block, but wide enough to look into.
  const size = { w: clamp(rect.w - 1.4, 4.6, 8), d: clamp(rect.d - 1.4, 3.8, 6.6) };
  return { kind: "folder", index, district: index, x: rect.x + rect.w / 2, z: rect.z + rect.d / 2, ...size, ...stack(floors, 0.5) };
}

/** null for files without functions, such as documents, settings and images. The function at `line` always gets a floor. */
export function openFile(plan: CityPlan, index: number, most = 20, line?: number): OpenPlace | null {
  const b = plan.buildings[index];
  const symbols = b.file.symbols;
  if (!symbols?.length) return null;
  // Too many to show: keep the longest ones, still in the order of the file.
  const keep = symbols.length > most ? new Set([...symbols].sort((x, y) => Number(y.line === line) - Number(x.line === line) || y.lines - x.lines).slice(0, most - 1)) : new Set(symbols);
  const shown = symbols.filter((s) => keep.has(s));
  // Just "push", because "AppContext.push" times twenty hides the part that differs. Two with the same name get their class in front.
  const twins = new Map<string, number>();
  for (const s of shown) twins.set(s.name, (twins.get(s.name) ?? 0) + 1);
  const floors = shown.map((s): Unplaced => ({
    key: `${s.line}:${s.name}`,
    name: s.in && twins.get(s.name)! > 1 ? `${s.in}.${s.name}` : s.name,
    detail: count(s.lines, "line"),
    color: colorOf(b.file.language),
    h: floorHeight(s.lines * 3), // functions are much shorter than files
    desks: clamp(2 + Math.round(s.lines / 10), 3, 8),
    opens: { kind: "code", from: s.line, to: s.line + s.lines - 1 },
  }));
  if (symbols.length > shown.length) floors.push(restOf(symbols.length - shown.length, "piece"));
  // A tall building with two functions stays tall: the part without functions is closed.
  const needed = floors.reduce((sum, f) => sum + f.h, 0);
  // A very tall one gets wider, or you couldn't look into it.
  const size = { w: clamp(b.w * 1.15, Math.max(4.2, needed * 0.23), 8), d: clamp(b.d * 1.15, Math.max(3.6, needed * 0.19), 6.6) };
  return { kind: "file", index, district: b.district, x: b.x, z: b.z, ...size, ...stack(floors, Math.max(0.5, b.h - needed)) };
}

type Unplaced = Omit<Floor, "y">;

const floorHeight = (lines: number) => 1.25 + Math.min(0.9, Math.sqrt(lines) / 32);

const restOf = (n: number, word: string): Unplaced => ({
  key: "rest", name: `and ${count(n, `more ${word}`)}`, detail: "", color: "#8b979c", h: 1.25, desks: 0, opens: { kind: "rest", count: n },
});

function stack(floors: Unplaced[], base: number): { floors: Floor[]; base: number; h: number } {
  let y = base + floors.reduce((sum, f) => sum + f.h, 0);
  const h = y;
  return { base, h, floors: floors.map((f) => ({ ...f, y: (y -= f.h) })) };
}

/** 1 = sinks until only its lowest part is left, 2 = gone. Buildings that aren't listed stay. */
export type Aside = Map<number, 1 | 2>;

/**
 * Which buildings step aside for an open one. The open building takes the place of its folder, and
 * anything tall and close enough to hide it sinks, on every side, so you can walk around it.
 */
export function makeWay(plan: CityPlan, open: OpenPlace): Aside {
  const aside: Aside = new Map();
  for (const b of plan.buildings) {
    const gapX = Math.abs(b.x - open.x) - (b.w + open.w) / 2;
    const gapZ = Math.abs(b.z - open.z) - (b.d + open.d) / 2;
    const own = open.kind === "folder" ? b.district === open.index : b.index === open.index;
    if (own || Math.max(gapX, gapZ) < 0.5) aside.set(b.index, 2);
    else if (b.h > 2 + 0.55 * Math.hypot(Math.max(0, gapX), Math.max(0, gapZ))) aside.set(b.index, 1);
  }
  return aside;
}

/** A name tag beside every floor. */
export function floorSigns({ x, z, w, d, floors }: OpenPlace): Sign[] {
  return floors.map((f, i) => ({
    key: `f:${f.key}`, x, y: PAVEMENT_TOP + f.y + f.h / 2, z, text: f.name, detail: f.detail, kind: "floor", priority: 8000 - i, beside: { w, d, color: f.color },
  }));
}

/** The city with the open building in it, for the camera and the roads. They treat it like any other. */
export function withOpen(plan: CityPlan, open: OpenPlace | null): CityPlan {
  if (!open) return plan;
  const { x, z, w, d, h, district } = open;
  const index = plan.buildings.length;
  const file = plan.buildings[open.kind === "file" ? open.index : plan.districts[open.index].buildings[0]].file;
  const building: Building = { file, index, district, kind: "office", x, z, w, d, h, rows: open.floors.length };
  // Roads to and from an opened file start at its new roof.
  const byPath = open.kind === "file" ? new Map(plan.byPath).set(file.path, index) : plan.byPath;
  return { ...plan, buildings: [...plan.buildings, building], byPath };
}
