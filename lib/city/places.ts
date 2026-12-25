// The file or folder that a link or the Back button asks for, found in the city.
import type { CityPlan } from "./layout.ts";

export interface Place {
  kind: "building" | "district";
  index: number;
  /** Clicked in the city, so the keyboard focus can stay there. */
  byClick: boolean;
  /** A subfolder of the district, when someone went further into a big folder. */
  inside?: string;
  /** The first line of the function someone searched for. */
  line?: number;
}

export function findFile(plan: CityPlan, path: string): Place | null {
  const index = plan.byPath.get(path);
  return index === undefined ? null : { kind: "building", index, byClick: false };
}

export function findFolder(plan: CityPlan, path: string): Place | null {
  const exact = plan.districts.find((d) => d.district.path === path);
  // Not a district: then it's either inside one, or it holds several.
  const index = exact?.index ?? plan.buildings.find((b) => b.file.path.startsWith(`${path}/`))?.district;
  if (index === undefined) return null;
  const deeper = !exact && !plan.districts[index].district.path.startsWith(`${path}/`);
  return { kind: "district", index, byClick: false, inside: deeper ? path : undefined };
}

/** "file:src/app.py" or "folder:src" → that place, if it's on the map. */
export function findOpen(plan: CityPlan, open: string): Place | null {
  const path = open.slice(open.indexOf(":") + 1);
  return open.startsWith("file:") ? findFile(plan, path) : open.startsWith("folder:") ? findFolder(plan, path) : null;
}

/**
 * The place a link opens at. A file that isn't on the map would open nothing without a word, so the visitor
 * gets a note instead: the file may be gone from the project, or be one the map leaves out.
 */
export function openFromLink(plan: CityPlan, open: string): { place: Place | null; note: string } {
  const place = findOpen(plan, open);
  const [, kind, path] = /^(file|folder):(.+)$/s.exec(open) ?? [];
  if (place || !kind) return { place, note: "" };
  const why = kind === "file" ? "be one of the files the map leaves out" : "hold only files the map leaves out";
  return { place: null, note: `That ${kind} isn't in this city: ${path}. It may have been moved or deleted, or ${why}.` };
}

/**
 * A link pasted from GitHub names a file or a folder after the branch, but by the time it reaches the city only the
 * path is left. A folder has files on the map inside it. Anything else is taken for a file when its name has an
 * ending, like "package-lock.json", which people link to far more often than to a folder that isn't on the map.
 */
export function kindOfPasted(paths: string[], path: string): "file" | "folder" {
  if (paths.includes(path)) return "file";
  if (paths.some((p) => p.startsWith(`${path}/`))) return "folder";
  return /\.[^./]+$/.test(path) ? "file" : "folder";
}
