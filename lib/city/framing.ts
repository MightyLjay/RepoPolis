// Works out where the camera should stand so a set of points exactly fills the screen. Pure maths.
import type { Building, CityPlan } from "./layout.ts";
import { blockedBy, type HeightNow } from "./picking.ts";

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** What the camera looks at, and from how far. */
export interface Shot {
  target: Point;
  distance: number;
}

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * `turn` is the direction around the city and `tilt` how far from straight above, both in radians.
 * `tanX` and `tanY` say how wide and tall the free part of the screen is.
 */
export function frame(points: Point[], turn: number, tilt: number, tanX: number, tanY: number): Shot {
  // The camera's own directions: back towards the camera, to its right, and up on the screen.
  const back = { x: Math.sin(turn) * Math.sin(tilt), y: Math.cos(tilt), z: Math.cos(turn) * Math.sin(tilt) };
  const right = { x: Math.cos(turn), y: 0, z: -Math.sin(turn) };
  const up = { x: -Math.sin(turn) * Math.cos(tilt), y: Math.sin(tilt), z: -Math.cos(turn) * Math.cos(tilt) };

  // How far back each edge of the screen asks us to stand, if we looked straight at 0,0,0.
  let l = -Infinity, r = -Infinity, t = -Infinity, b = -Infinity;
  for (const p of points) {
    const near = dot(p, back), x = dot(p, right) / tanX, y = dot(p, up) / tanY;
    r = Math.max(r, near + x);
    l = Math.max(l, near - x);
    t = Math.max(t, near + y);
    b = Math.max(b, near - y);
  }
  // Looking a bit to the side gives the same room left and right, and the same above and below.
  const aside = ((r - l) / 2) * tanX;
  const above = ((t - b) / 2) * tanY;
  return {
    target: { x: right.x * aside + up.x * above, y: right.y * aside + up.y * above, z: right.z * aside + up.z * above },
    distance: Math.max((r + l) / 2, (t + b) / 2),
  };
}

/** The corners of these buildings, on the ground and at the roof. */
export function cornersOf(buildings: Building[]): Point[] {
  return buildings.flatMap((b) =>
    [-0.5, 0.5].flatMap((sx) => [-0.5, 0.5].flatMap((sz) => [0, b.h].map((y) => ({ x: b.x + sx * b.w, y, z: b.z + sz * b.d })))),
  );
}

/** The free part of the screen in pixels, the whole picture's height, and the camera's field of view in degrees. */
export interface Screen {
  w: number;
  h: number;
  height: number;
  fieldOfView: number;
}

export interface BuildingShot extends Shot {
  turn: number;
  tilt: number;
}

/** A sign stands this many pixels tall above its point on the roof, with a little room to spare. */
const SIGN_ROOM = 48;

/**
 * Where to stand to visit one building: the building, its sign and a bit of the streets around it in
 * the free part of the screen, from the side with the clearest view and close to the direction `now`.
 */
export function buildingShot(plan: CityPlan, index: number, now: number, screen: Screen, height: HeightNow): BuildingShot {
  const b = plan.buildings[index];
  const middle = { x: b.x, y: b.h * 0.5, z: b.z };
  const half = Math.tan((screen.fieldOfView / 2) * (Math.PI / 180)) * 0.9; // 0.9 leaves a margin
  const tanX = half * (screen.w / screen.height);
  const tanY = half * (Math.max(screen.h / 2, screen.h - 2 * SIGN_ROOM) / screen.height);
  // Measured from the building's middle. Measured from the middle of the city, as before, the camera
  // stood too close to buildings on the near side and cut off their signs.
  const around = cornersOf([{ ...b, x: 0, z: 0, w: b.w * 3.4, d: b.d * 3.4, h: b.h + 1 }]).map((p) => ({ ...p, y: p.y - middle.y }));
  let best: BuildingShot & { cost: number } = { target: middle, distance: 15, turn: now, tilt: 0.95, cost: Infinity };
  for (const tilt of [0.95, 0.75, 0.52]) {
    for (let step = 0; step < 12; step++) {
      // Walk around the building. Staying close to the current direction wins ties, so the camera
      // doesn't swing around for nothing.
      const away = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 6);
      const turn = now + away;
      const shot = frame(around, turn, tilt, tanX, tanY);
      const distance = Math.max(15, shot.distance);
      const target = { x: middle.x + shot.target.x, y: middle.y + shot.target.y, z: middle.z + shot.target.z };
      const eye = { x: target.x + Math.sin(turn) * Math.sin(tilt) * distance, y: target.y + Math.cos(tilt) * distance, z: target.z + Math.cos(turn) * Math.sin(tilt) * distance };
      const cost = blockedBy(plan, eye, middle, index, height) * 3 + blockedBy(plan, eye, { ...middle, y: b.h * 0.95 }, index, height) * 4 + Math.abs(away) * 0.5 + (0.95 - tilt) * 2.5;
      if (cost < best.cost) best = { target, distance, turn, tilt, cost };
    }
  }
  const { target, distance, turn, tilt } = best;
  return { target, distance, turn, tilt };
}

/** What the camera shows when an answer opens: all its stops, or the whole city when none of them is on the map. */
export type AnswerShot = { kind: "buildings"; indexes: number[] } | { kind: "overview" };

export function answerShot(plan: CityPlan, paths: string[]): AnswerShot {
  const indexes = paths.map((path) => plan.byPath.get(path)).filter((i) => i !== undefined);
  return indexes.length ? { kind: "buildings", indexes } : { kind: "overview" };
}
