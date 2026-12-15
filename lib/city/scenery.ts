// Places the trees. Pure maths with fixed "random" numbers, so a repo always gets the same city.
import type { CityPlan } from "./layout.ts";
import type { Rect } from "./treemap.ts";

export interface Tree {
  x: number;
  z: number;
  size: number;
  /** Round trees stand in streets and parks, pointed ones around the city. */
  round: boolean;
}

/** A small repeatable random number generator (mulberry32). */
export function randomFrom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far the island reaches beyond the city. */
export const SHORE = 5;
export const ISLAND_CORNER = 5;

export function plantTrees(plan: CityPlan, limit = 2600): Tree[] {
  const random = randomFrom(plan.buildings.length * 31 + plan.districts.length);
  const trees: Tree[] = [];
  const around = (r: Rect, spacing: number, chance: number, wobble: number, size: number, round: boolean) => {
    const total = 2 * (r.w + r.d);
    for (let at = spacing / 2; at < total; at += spacing) {
      if (random() > chance) continue;
      const p = alongEdge(r, at);
      trees.push({ x: p.x + (random() - 0.5) * wobble, z: p.z + (random() - 0.5) * wobble, size: size * (0.7 + random() * 0.6), round });
    }
  };

  // A loose ring of park around the city, then a row of street trees on every pavement.
  const { ground: g } = plan;
  for (const out of [1.7, 2.9]) around({ x: g.x - out, z: g.z - out, w: g.w + 2 * out, d: g.d + 2 * out }, 1.5, 0.62, 1, 1.25, false);
  for (const { park, rect } of plan.districts) {
    for (let i = 0; park && i < Math.min(60, (park.w * park.d) / 2.4); i++) {
      const x = park.x + (0.06 + 0.88 * random()) * park.w;
      const z = park.z + (0.06 + 0.88 * random()) * park.d;
      const onPavement = x > rect.x - 0.5 && x < rect.x + rect.w + 0.5 && z > rect.z - 0.5 && z < rect.z + rect.d + 0.5;
      if (!onPavement) trees.push({ x, z, size: 0.6 + random() * 0.7, round: random() < 0.6 });
    }
  }
  const spacing = Math.max(1.9, plan.districts.reduce((n, d) => n + 2 * (d.rect.w + d.rect.d), 0) / limit);
  for (const { rect } of plan.districts) around({ x: rect.x + 0.36, z: rect.z + 0.36, w: rect.w - 0.72, d: rect.d - 0.72 }, spacing, 0.7, 0.1, 0.62, true);
  return trees.slice(0, limit);
}

/** Street lamps along the edge of every pavement, fewer of them in a very big city. */
export function placeLamps(plan: CityPlan, limit = 1500): { x: number; z: number }[] {
  const edges = plan.districts.map(({ rect }) => ({ x: rect.x + 0.14, z: rect.z + 0.14, w: rect.w - 0.28, d: rect.d - 0.28 }));
  const total = edges.reduce((sum, e) => sum + 2 * (e.w + e.d), 0);
  const spacing = Math.max(3.1, total / limit);
  return edges.flatMap((e) => {
    const around = 2 * (e.w + e.d);
    const lamps = Math.max(2, Math.round(around / spacing));
    return Array.from({ length: lamps }, (_, i) => alongEdge(e, ((i + 0.5) / lamps) * around));
  });
}

/** A point on the edge of a rectangle, `at` units along it, going round once. */
export function alongEdge(r: Rect, at: number): { x: number; z: number } {
  if (at < r.w) return { x: r.x + at, z: r.z };
  at -= r.w;
  if (at < r.d) return { x: r.x + r.w, z: r.z + at };
  at -= r.d;
  if (at < r.w) return { x: r.x + r.w - at, z: r.z + r.d };
  return { x: r.x, z: r.z + r.d - (at - r.w) };
}
