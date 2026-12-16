// Opens a place up into floors. A folder becomes one building with a file on every floor, and the
// building of a file shows the functions inside it. No 3D code here, so it can be tested without a browser.
import { mediaKind } from "../files.ts";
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
  opens: { kind: "file"; path: string } | { kind: "code"; from: number; to: number } | { kind: "rest"; count: number };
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
export function nameInFolder(path: string, folder: string): string {
  return shortPath(folder === "(root)" ? path : path.slice(folder.length + 1), 30);
}

export function openFolder(plan: CityPlan, index: number, most = 20): OpenPlace {
  const { district, rect, buildings } = plan.districts[index];
  const files = filesByUse(buildings.map((i) => plan.buildings[i].file));
  const shown = files.length > most ? files.slice(0, most - 1) : files;
  const floors = shown.map((file): Unplaced => ({
    key: file.path,
    name: nameInFolder(file.path, district.path),
    detail: mediaKind(file.path) ? fileSize(file.bytes) : count(file.lines, "line"),
    color: colorOf(file.language),
    h: floorHeight(file.lines),
    desks: mediaKind(file.path) ? 0 : clamp(2 + (file.symbols?.length ?? 1), 3, 8),
    opens: { kind: "file", path: file.path },
  }));
  if (files.length > shown.length) floors.push(restOf(files.length - shown.length, "file"));
  // Never wider than its block, but wide enough to look into.
  const size = { w: clamp(rect.w - 1.4, 4.6, 8), d: clamp(rect.d - 1.4, 3.8, 6.6) };
  return { kind: "folder", index, district: index, x: rect.x + rect.w / 2, z: rect.z + rect.d / 2, ...size, ...stack(floors, 0.5) };
}

/** null for files without functions, such as documents, settings and images. */
export function openFile(plan: CityPlan, index: number, most = 20): OpenPlace | null {
  const b = plan.buildings[index];
  const symbols = b.file.symbols;
  if (!symbols?.length) return null;
  // Too many to show: keep the longest ones, still in the order of the file.
  const keep = symbols.length > most ? new Set([...symbols].sort((x, y) => y.lines - x.lines).slice(0, most - 1)) : new Set(symbols);
  const shown = symbols.filter((s) => keep.has(s));
  const floors = shown.map((s): Unplaced => ({
    key: `${s.line}:${s.name}`,
    name: s.in ? `${s.in}.${s.name}` : s.name,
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
