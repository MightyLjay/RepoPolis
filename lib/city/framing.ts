// Works out where the camera should stand so a set of points exactly fills the screen. Pure maths.
import type { Building, CityPlan } from "./layout.ts";
import { blockedBy, type HeightNow } from "./picking.ts";
import { halfWidthOf, SIGN_ABOVE_ROOF, stopSign } from "./signs.ts";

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

/** The camera's own directions: back towards the camera, to its right, and up on the screen. */
const directions = (turn: number, tilt: number) => ({
  back: { x: Math.sin(turn) * Math.sin(tilt), y: Math.cos(tilt), z: Math.cos(turn) * Math.sin(tilt) },
  right: { x: Math.cos(turn), y: 0, z: -Math.sin(turn) },
  up: { x: -Math.sin(turn) * Math.cos(tilt), y: Math.sin(tilt), z: -Math.cos(turn) * Math.cos(tilt) },
});

/**
 * `turn` is the direction around the city and `tilt` how far from straight above, both in radians.
 * `tanX` and `tanY` say how wide and tall the free part of the screen is.
 */
export function frame(points: Point[], turn: number, tilt: number, tanX: number, tanY: number): Shot {
  const { back, right, up } = directions(turn, tilt);

  // How far back each edge of the screen asks us to stand, if we looked straight at 0,0,0.
  let l = -Infinity, r = -Infinity, t = -Infinity, b = -Infinity;
  let front = -Infinity, rear = Infinity;
  for (const p of points) {
    const near = dot(p, back), x = dot(p, right) / tanX, y = dot(p, up) / tanY;
    r = Math.max(r, near + x);
    l = Math.max(l, near - x);
    t = Math.max(t, near + y);
    b = Math.max(b, near - y);
    front = Math.max(front, near);
    rear = Math.min(rear, near);
  }
  // Looking a bit to the side gives the same room left and right, and the same above and below.
  const aside = ((r - l) / 2) * tanX;
  const above = ((t - b) / 2) * tanY;
  // Turning the camera goes around the target, so that has to be in the middle of the points. With the target further away
  // or closer by, the picture would be the same, but the points would swing off the screen at the first turn.
  const deep = (front + rear) / 2;
  return {
    target: { x: right.x * aside + up.x * above + back.x * deep, y: right.y * aside + up.y * above + back.y * deep, z: right.z * aside + up.z * above + back.z * deep },
    distance: Math.max((r + l) / 2, (t + b) / 2) - deep,
  };
}

/** A sign standing on a point. `half` its width and its height `above` the point are measured like tanX and tanY. */
export interface StandingSign extends Point {
  half: number;
  above: number;
}

/** Like `frame`, with the signs in the picture too. A sign keeps its size on the screen, however far away the camera is. */
export function frameWithSigns(points: Point[], signs: StandingSign[], turn: number, tilt: number, tanX: number, tanY: number): Shot {
  const { back, right, up } = directions(turn, tilt);
  let shot = frame(points, turn, tilt, tanX, tanY);
  // From further away a sign covers more of the city, which can ask for a few more steps back. Each round asks for
  // less than the one before: on a narrow screen a sign counts for at most 0.6 of the room beside it.
  for (let round = 0; round < 12; round++) {
    const edges = signs.flatMap((sign) => {
      const away = shot.distance + dot(shot.target, back) - dot(sign, back);
      const side = Math.min(sign.half, tanX * 0.6) * away, top = Math.min(sign.above, tanY * 0.6) * away;
      return [-side, side].map((across) => ({ x: sign.x + right.x * across + up.x * top, y: sign.y + up.y * top, z: sign.z + right.z * across + up.z * top }));
    });
    shot = frame([...points, ...edges], turn, tilt, tanX, tanY);
  }
  return shot;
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

/** A building on a tour, and the text on its sign. */
export interface Stop {
  index: number;
  sign: string;
}

/** Where to stand to see all stops of a tour with their signs, close to the direction `now`. */
export function stopsShot(plan: CityPlan, stops: Stop[], now: number, screen: Screen, height: HeightNow): BuildingShot {
  const tilt = 0.9;
  const list = stops.map((s) => plan.buildings[s.index]);
  const corners = cornersOf(list);
  // The side from which most of them can be seen.
  let best = { turn: now, cost: Infinity };
  for (let step = 0; step < 12; step++) {
    const away = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 6);
    const { target, distance } = frame(corners, now + away, tilt, 0.3, 0.3);
    const eye = { x: target.x + Math.sin(now + away) * Math.sin(tilt) * distance, y: target.y + Math.cos(tilt) * distance, z: target.z + Math.cos(now + away) * Math.sin(tilt) * distance };
    const hidden = list.reduce((sum, b) => sum + blockedBy(plan, eye, { x: b.x, y: b.h * 0.7, z: b.z }, b.index, height), 0);
    if (hidden * 2 + Math.abs(away) < best.cost) best = { turn: now + away, cost: hidden * 2 + Math.abs(away) };
  }
  const half = Math.tan((screen.fieldOfView / 2) * (Math.PI / 180));
  const pixel = (2 * half) / screen.height;
  const signs = stops.map(({ sign }, i) => ({ x: list[i].x, y: list[i].h + SIGN_ABOVE_ROOF, z: list[i].z, half: halfWidthOf(sign) * pixel, above: SIGN_ROOM * pixel }));
  // 0.9 leaves a margin.
  const tanX = half * 0.9 * (screen.w / screen.height), tanY = half * 0.9 * (screen.h / screen.height);
  let shot = frameWithSigns(corners, signs, best.turn, tilt, tanX, tanY);
  // On a small phone, whole names side by side would ask for more steps back than it takes to see the whole city. That's
  // too far: then only the numbers get room, and a name shows where it can (see placeStops).
  if (shot.distance > 1.1 * frame(cornersOf(plan.buildings), best.turn, tilt, tanX, tanY).distance) {
    shot = frameWithSigns(corners, signs.map((s) => ({ ...s, half: halfWidthOf("1") * pixel })), best.turn, tilt, tanX, tanY);
  }
  const { target, distance } = shot;
  return { target, distance: Math.max(26, distance), turn: best.turn, tilt };
}

/** What the camera shows when an answer opens: all its stops, or the whole city when none of them is on the map. */
export type AnswerShot = { kind: "stops"; stops: Stop[] } | { kind: "overview" };

export function answerShot(plan: CityPlan, tour: { path: string; title: string }[]): AnswerShot {
  const stops = tour.flatMap(({ path, title }, i) => {
    const index = plan.byPath.get(path);
    return index === undefined ? [] : [{ index, sign: stopSign(i, title) }];
  });
  return stops.length ? { kind: "stops", stops } : { kind: "overview" };
}
