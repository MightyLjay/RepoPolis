// What the map key lists: the kinds of roads, how many are estimates, and the roof colours.
import type { Edge, RepoMap } from "../types.ts";
import { colorKey } from "./colors.ts";

export interface LegendKey {
  /** How many roads are estimates. */
  estimated: number;
  types: Set<Edge["type"]>;
  languages: { color: string; name: string }[];
}

const keys = new WeakMap<RepoMap, LegendKey>();

/** Worked out once per map. The page draws again on every move of the mouse, and a big map has 100,000 roads. */
export function legendKey(map: RepoMap): LegendKey {
  let key = keys.get(map);
  if (!key) {
    key = {
      estimated: map.edges.filter((e) => e.estimated).length,
      types: new Set(map.edges.map((e) => e.type)),
      languages: colorKey(Object.keys(map.stats.languages), Infinity),
    };
    keys.set(map, key);
  }
  return key;
}
