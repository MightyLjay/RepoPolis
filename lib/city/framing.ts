// Works out where the camera should stand so a set of points exactly fills the screen. Pure maths.
import type { Building } from "./layout.ts";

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
