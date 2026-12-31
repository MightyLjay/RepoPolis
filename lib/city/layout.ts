// Turns map data into a city plan: where each district and building stands and how big it is.
// No 3D code here, so it can be tested without a browser.
import { besideTheCode, isUnread, mediaKind } from "../files.ts";
import type { District, RepoFile, RepoMap } from "../types.ts";
import { centerOf, inset, treemap, type Rect } from "./treemap.ts";

/** What a building looks like. It depends on what the file is for. */
export type BuildingKind = "office" | "house" | "workshop" | "kiosk";

export interface Building {
  file: RepoFile;
  index: number;
  district: number;
  kind: BuildingKind;
  /** Middle of the building on the ground. */
  x: number;
  z: number;
  w: number;
  d: number;
  /** Height: grows with the number of lines. */
  h: number;
  /** Rows of windows: one per function or class, as far as they fit. 0 when we can't tell. */
  rows: number;
}

export interface DistrictPlot {
  district: District;
  index: number;
  /** The pavement the buildings stand on. */
  rect: Rect;
  /** The pavement plus half the street around it. Streets run along the edges of these. */
  cell: Rect;
  buildings: number[];
  /** Grass, where the block is bigger than its buildings need. The pavement can lie on top of it. */
  park?: Rect;
  /** Average building height, for the simple block shown from far away. */
  mass: number;
  /** Tests, documents or the website about a library: beside the project's own code. */
  beside: boolean;
}

export interface CityPlan {
  buildings: Building[];
  districts: DistrictPlot[];
  /** Blocks around each top folder. The wider avenues run along their edges. */
  quarters: Rect[];
  /** The whole city, centred on 0,0. */
  ground: Rect;
  /** Distance from the middle to the furthest corner. */
  radius: number;
  /** File path → index in `buildings`. */
  byPath: Map<string, number>;
}

/** How far the pavement sticks out above the street. Buildings stand on it. */
export const PAVEMENT_TOP = 0.16;

/** Space between buildings, and from a street's middle to the pavement. Bigger roads between top folders. */
const ALLEY = 0.55;
const STREET = 1;
const AVENUE = 0.55;
const PAVEMENT = 0.75;

export function planCity(map: RepoMap): CityPlan {
  const filesIn = new Map<string, number[]>();
  map.files.forEach((f, i) => {
    const list = filesIn.get(f.district);
    if (list) list.push(i);
    else filesIn.set(f.district, [i]);
  });
  const districts = map.districts.filter((d) => filesIn.has(d.path));

  // Districts of the same top folder (src/api, src/ui) are neighbours, with wider avenues around them.
  const groups = new Map<string, number[]>();
  districts.forEach((d, i) => {
    const top = d.path.split("/")[0];
    const list = groups.get(top);
    if (list) list.push(i);
    else groups.set(top, [i]);
  });

  const plotArea = (file: RepoFile) => (buildingSide(file) + ALLEY) ** 2;
  // Leave room for the streets and the pavement, or small districts would be nothing but street.
  const districtArea = districts.map((d) => {
    // A one-file folder still needs a block wide enough to look like one.
    const inner = Math.max(4, Math.sqrt(filesIn.get(d.path)!.reduce((sum, i) => sum + plotArea(map.files[i]), 0)));
    return (inner + 2 * (STREET + PAVEMENT)) ** 2;
  });
  const groupList = [...groups.values()];
  const groupArea = groupList.map((g) => (Math.sqrt(g.reduce((sum, i) => sum + districtArea[i], 0)) + 2 * AVENUE) ** 2);

  // A folder with two files next to one with two hundred would end up as a sliver. Give it a bit more.
  const least = groupArea.reduce((sum, a) => sum + a, 0) * 0.013;
  groupArea.forEach((a, i) => { groupArea[i] = Math.max(a, least); });
  const total = groupArea.reduce((sum, a) => sum + a, 0) || 1;
  const depth = Math.sqrt(total / 1.35); // a bit wider than deep, like a screen
  const ground: Rect = { x: -total / depth / 2, z: -depth / 2, w: total / depth, d: depth };

  const beside = besideTheCode(map);
  const plots: DistrictPlot[] = new Array(districts.length);
  const buildings: Building[] = new Array(map.files.length);
  const quarters = treemap(groupArea, ground);
  quarters.forEach((groupRect, g) => {
    const members = groupList[g];
    const inside = groupList.length > 1 ? inset(groupRect, AVENUE) : groupRect;
    treemap(members.map((i) => districtArea[i]), inside).forEach((cell, n) => {
      const index = members[n];
      const files = filesIn.get(districts[index].path)!;
      const { rect, park } = splitBlock(inset(cell, STREET), files.reduce((sum, i) => sum + plotArea(map.files[i]), 0));
      treemap(files.map((i) => plotArea(map.files[i])), inset(rect, PAVEMENT)).forEach((plot, k) => {
        buildings[files[k]] = placeBuilding(map.files[files[k]], files[k], index, plot);
      });
      const mass = files.reduce((sum, i) => sum + buildings[i].h, 0) / files.length;
      plots[index] = { district: districts[index], index, rect, cell, park, buildings: files, mass, beside: beside(`${districts[index].path}/`) };
    });
  });

  return {
    buildings,
    districts: plots,
    quarters: groupList.length > 1 ? quarters : [],
    ground,
    radius: Math.hypot(ground.w, ground.d) / 2,
    byPath: new Map(map.files.map((f, i) => [f.path, i])),
  };
}

/** Decides how much of a block is built on. `area` is what the buildings need. */
function splitBlock(block: Rect, area: number): { rect: Rect; park?: Rect } {
  const long = Math.max(block.w, block.d);
  const short = Math.min(block.w, block.d);
  // Far more room than it needs: a small square in the middle of a park, not one giant building.
  const side = Math.max(3, Math.sqrt(area) * 1.25) + 2 * PAVEMENT;
  if (block.w * block.d > 2.5 * side * side) {
    const w = Math.min(side, block.w);
    const d = Math.min(side, block.d);
    return { rect: { x: block.x + (block.w - w) / 2, z: block.z + (block.d - d) / 2, w, d }, park: block };
  }
  // More than 2.4 times as long as it's wide: a park at one end.
  if (long <= short * 2.4) return { rect: block };
  const built = short * 2;
  const gap = 0.4;
  return block.w > block.d
    ? { rect: { ...block, w: built }, park: { ...block, x: block.x + built + gap, w: block.w - built - gap } }
    : { rect: { ...block, d: built }, park: { ...block, z: block.z + built + gap, d: block.d - built - gap } };
}

/** Wider when more files use it, so the places everything depends on stand out. */
function buildingSide(file: RepoFile): number {
  if (isUnread(file)) return 1.1;
  return 1.7 + 0.42 * Math.log2(1 + file.importedBy);
}

function placeBuilding(file: RepoFile, index: number, district: number, plot: Rect): Building {
  const { x, z } = centerOf(plot);
  // Plots can be stretched. A building shouldn't look like a wall, so limit how long it gets.
  const w = Math.max(0.5, plot.w - ALLEY);
  const d = Math.max(0.5, plot.d - ALLEY);
  const kind = kindOf(file);
  const h = heightOf(file);
  return {
    file, index, district, kind, x, z, h,
    w: Math.min(w, d * 1.7),
    d: Math.min(d, w * 1.7),
    // Each row needs a minimum height to be visible.
    rows: file.symbols?.length ? Math.max(1, Math.min(file.symbols.length, Math.floor(h / 0.5))) : 0,
  };
}

/** The square root keeps a 5,000-line file impressive without making a 100-line one invisible. */
export function heightOf(file: RepoFile): number {
  if (mediaKind(file.path)) return 0.7;
  if (file.unread) return 1.2; // its lines aren't counted
  return Math.min(42, 0.8 + 0.42 * Math.sqrt(file.lines));
}

/** How much of a building still sticks out while an answer is open and the building isn't part of it. */
export const sunkHeight = (height: number) => Math.min(height, 1 + height * 0.12);

const DOCS = new Set(["markdown", "text", "document", "notebook"]);

function kindOf(file: RepoFile): BuildingKind {
  if (mediaKind(file.path)) return "kiosk";
  if (/(^|\/)(requirements|constraints|cmakelists)[^/]*$/i.test(file.path)) return "workshop"; // settings that happen to end in .txt
  if (DOCS.has(file.language) || /(^|\/)(readme|license|changelog|contributing|authors)[^/]*$/i.test(file.path)) return "house";
  // No floors and no roads: settings, data and other files that support the code.
  return file.parsedBy === "none" ? "workshop" : "office";
}

/** The district a folder road leads to: the folder itself, or the biggest district inside it. */
export function districtOfFolder(plan: CityPlan, folder: string): number | undefined {
  const exact = plan.districts.findIndex((p) => p.district.path === folder);
  if (exact !== -1) return exact;
  let best: number | undefined;
  for (const plot of plan.districts) {
    const path = plot.district.path;
    const related = path.startsWith(`${folder}/`) || folder.startsWith(`${path}/`);
    if (related && (best === undefined || plot.buildings.length > plan.districts[best].buildings.length)) best = plot.index;
  }
  return best;
}
