// Works out which roads to draw and the curve each one follows. No 3D code here either.
import type { Edge } from "../types.ts";
import { districtOfFolder, type CityPlan } from "./layout.ts";

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface Road {
  from: Point;
  to: Point;
  /** "tour" is the route between the stops of an answer, not a connection in the code. */
  type: Edge["type"] | "tour";
  estimated: boolean;
  /** How many connections it stands for. Highways between districts bundle many. */
  count: number;
}

/** One road per connection of a building, in both directions. */
export function roadsOfBuilding(plan: CityPlan, edges: Edge[], path: string): Road[] {
  const roads: Road[] = [];
  for (const edge of edges) {
    if (edge.from !== path && edge.to !== path) continue;
    const road = roadOf(plan, edge);
    if (road) roads.push(road);
  }
  return roads;
}

/** Roads between the buildings on a list, for example the ones that answer a question. */
export function roadsBetween(plan: CityPlan, edges: Edge[], paths: Set<string>): Road[] {
  return edges.filter((e) => paths.has(e.from) && paths.has(e.to)).map((e) => roadOf(plan, e)).filter((r) => r !== undefined);
}

/** The route of a guided tour: from each stop to the next. */
export function tourRoute(plan: CityPlan, paths: string[]): Road[] {
  const stops = paths.map((path) => plan.byPath.get(path)).filter((i) => i !== undefined);
  return stops.slice(1).map((to, i) => ({ from: roofOf(plan, stops[i]), to: roofOf(plan, to), type: "tour", estimated: false, count: 2 }));
}

/** With more than this many roads, the city disappears under them and slow graphics cards can't keep up. */
export const MOST_ROADS = 2500;

/** Every road, most important destinations first, up to a limit. */
export function allRoads(plan: CityPlan, edges: Edge[], limit = MOST_ROADS): Road[] {
  const users = new Map<string, number>();
  for (const e of edges) users.set(e.to, (users.get(e.to) ?? 0) + 1);
  return [...edges]
    .sort((a, b) => users.get(b.to)! - users.get(a.to)!)
    .slice(0, limit)
    .map((e) => roadOf(plan, e))
    .filter((r) => r !== undefined);
}

/**
 * One highway per pair of districts, however many files connect them. From far away this shows
 * which parts of the project depend on each other without drawing thousands of lines.
 */
export function highways(plan: CityPlan, edges: Edge[], limit = 80): Road[] {
  const pairs = new Map<string, { from: number; to: number; count: number; estimated: number; types: Record<Edge["type"], number> }>();
  for (const edge of edges) {
    const from = districtAt(plan, edge.from, "file");
    const to = districtAt(plan, edge.to, edge.kind);
    if (from === undefined || to === undefined || from === to) continue;
    const key = `${from}>${to}`;
    const pair = pairs.get(key) ?? { from, to, count: 0, estimated: 0, types: { import: 0, link: 0, media: 0 } };
    pair.count++;
    pair.types[edge.type]++;
    if (edge.estimated) pair.estimated++;
    pairs.set(key, pair);
  }
  return [...pairs.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((p) => ({
      from: middleOf(plan, p.from),
      to: middleOf(plan, p.to),
      count: p.count,
      estimated: p.estimated > p.count / 2,
      type: (Object.entries(p.types).sort((a, b) => b[1] - a[1])[0][0]) as Edge["type"],
    }));
}

function districtAt(plan: CityPlan, path: string, kind: Edge["kind"]): number | undefined {
  if (kind === "folder") return districtOfFolder(plan, path);
  const index = plan.byPath.get(path);
  return index === undefined ? undefined : plan.buildings[index].district;
}

function roadOf(plan: CityPlan, edge: Edge): Road | undefined {
  const a = plan.byPath.get(edge.from);
  if (a === undefined) return undefined;
  let to: Point;
  if (edge.kind === "folder") {
    const district = districtOfFolder(plan, edge.to);
    if (district === undefined || district === plan.buildings[a].district) return undefined;
    to = middleOf(plan, district);
  } else {
    const b = plan.byPath.get(edge.to);
    if (b === undefined) return undefined;
    to = roofOf(plan, b);
  }
  return { from: roofOf(plan, a), to, type: edge.type, estimated: edge.estimated, count: 1 };
}

const roofOf = (plan: CityPlan, index: number): Point => {
  const { x, z, h } = plan.buildings[index];
  return { x, y: h, z };
};

function middleOf(plan: CityPlan, district: number): Point {
  const { rect, mass } = plan.districts[district];
  return { x: rect.x + rect.w / 2, y: mass + 0.6, z: rect.z + rect.d / 2 };
}

/** Points along an arch between two places. Longer roads rise higher, so they clear the skyline. */
export function arch(road: Road, steps: number): Point[] {
  const { from, to } = road;
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const top = Math.max(from.y, to.y) + 1.2 + distance * 0.28;
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    // Cubic Bézier with both middle points at the top, straight above the ends.
    const y = u ** 3 * from.y + 3 * u * t * top + t ** 3 * to.y;
    // Ease sideways a little so the road leaves the roof upwards instead of through the building.
    const s = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
    points.push({ x: from.x + (to.x - from.x) * s, y, z: from.z + (to.z - from.z) * s });
  }
  return points;
}
