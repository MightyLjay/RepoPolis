// Finds the building or district under the pointer. Testing 5,000 plain boxes takes a fraction of a
// millisecond, while asking three.js to test every triangle would be felt on each mouse move.
import type { OpenPlace } from "./floors.ts";
import { PAVEMENT_TOP, type Building, type CityPlan } from "./layout.ts";

export interface Ray {
  origin: { x: number; y: number; z: number };
  direction: { x: number; y: number; z: number };
}

/** How tall a building is right now. Buildings sink while they're not part of an answer, or to make way for an open one. */
export type HeightNow = (building: Building) => number;
const fullHeight: HeightNow = (b) => b.h;

/** Distance to a box standing on the ground, or Infinity when the ray misses it. */
function hitBox(ray: Ray, x: number, z: number, w: number, d: number, h: number): number {
  let near = 0;
  let far = Infinity;
  const axes: [number, number, number, number][] = [
    [ray.origin.x, ray.direction.x, x - w / 2, x + w / 2],
    [ray.origin.y, ray.direction.y, 0, h],
    [ray.origin.z, ray.direction.z, z - d / 2, z + d / 2],
  ];
  for (const [origin, direction, min, max] of axes) {
    if (Math.abs(direction) < 1e-9) {
      if (origin < min || origin > max) return Infinity;
      continue;
    }
    const a = (min - origin) / direction;
    const b = (max - origin) / direction;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return Infinity;
  }
  return near;
}

/**
 * How many buildings stand between two points. The camera uses it to find a side from which the
 * building it's visiting can actually be seen.
 */
export function blockedBy(plan: CityPlan, from: Ray["origin"], to: Ray["origin"], except: number, height = fullHeight): number {
  const direction = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }; // not shortened, so 1 = the end point
  let blocked = 0;
  for (const b of plan.buildings) if (b.index !== except && hitBox({ origin: from, direction }, b.x, b.z, b.w, b.d, height(b)) < 0.98) blocked++;
  return blocked;
}

/** How far it is to the first wall, roof or street along a line of sight. Infinity for the sky. */
export function distanceToCity(plan: CityPlan, ray: Ray, height = fullHeight): number {
  const down = ray.direction.y;
  let nearest = down < -1e-6 ? (PAVEMENT_TOP - ray.origin.y) / down : Infinity;
  for (const b of plan.buildings) {
    const now = height(b);
    if (now > 0) nearest = Math.min(nearest, hitBox(ray, b.x, b.z, b.w, b.d, now + PAVEMENT_TOP));
  }
  return nearest < 0 ? Infinity : nearest;
}

/** True when a point is inside a building or just above its roof. */
export function insideBuilding(plan: CityPlan, at: Ray["origin"], height = fullHeight, margin = 1): boolean {
  return plan.buildings.some((b) => Math.abs(at.x - b.x) < b.w / 2 + margin && Math.abs(at.z - b.z) < b.d / 2 + margin && at.y < height(b) + margin);
}

/** A "floor" is one of the floors of the open building. */
export type Pick = { kind: "building" | "district" | "floor"; index: number } | null;

/** `far` is true when the city shows only district blocks, so buildings can't be picked. */
export function pick(plan: CityPlan, ray: Ray, far: boolean, height = fullHeight, open: OpenPlace | null = null): Pick {
  let best: Pick = null;
  let distance = Infinity;
  if (!far) {
    for (const b of plan.buildings) {
      const now = height(b);
      if (now <= 0) continue; // it made way for the open building
      const at = hitBox(ray, b.x, b.z, b.w + 0.2, b.d + 0.2, now + 0.2);
      if (at < distance) { distance = at; best = { kind: "building", index: b.index }; }
    }
    const at = open ? hitBox(ray, open.x, open.z, open.w, open.d, open.h + PAVEMENT_TOP) : Infinity;
    if (open && at < distance) {
      distance = at;
      const y = ray.origin.y + ray.direction.y * at - PAVEMENT_TOP;
      // The roof belongs to the top floor, which comes first. The closed base is the place itself.
      const floor = open.floors.findIndex((f) => y >= f.y);
      best = floor === -1 ? { kind: open.kind === "file" ? "building" : "district", index: open.index } : { kind: "floor", index: floor };
    }
  }
  for (const { rect, index, mass } of plan.districts) {
    const at = hitBox(ray, rect.x + rect.w / 2, rect.z + rect.d / 2, rect.w, rect.d, far ? mass : 0.16);
    if (at < distance) { distance = at; best = { kind: "district", index }; }
  }
  return best;
}
