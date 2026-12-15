// Draws a city as a flat picture (SVG), for the preview that appears when someone shares a link.
// The real 3D view needs a graphics card, which a server doesn't have, so this projects the same
// buildings onto paper: every corner is turned, tilted and flattened, then painted back to front.
import { colorOf } from "./colors.ts";
import type { Building, CityPlan } from "./layout.ts";
import { plantTrees, SHORE } from "./scenery.ts";
import type { Rect } from "./treemap.ts";

type Corner = [x: number, y: number, z: number];

const TURN = 0.62;
const TILT = 0.62;
const [cosTurn, sinTurn, cosTilt, sinTilt] = [Math.cos(TURN), Math.sin(TURN), Math.cos(TILT), Math.sin(TILT)];
/** Above this, small details would only make the picture bigger, not better. */
const MOST_WITH_WINDOWS = 1500;

const NIGHT = { sea: "#0b2338", wave: "#15395a", grass: "#23504b", street: "#26384d", pavement: "#3d5675", plaster: "#5f7797", window: "#ffc861", dark: "#22344c", tree: "#17433f", shadow: "#04101c" };

/** The city in a box of this size, as the inside of an <svg>. */
export function drawCity(plan: CityPlan, width: number, height: number): string {
  // Turn the ground, then look down on it at an angle. Larger y on paper is closer to the viewer.
  const flat = ([x, y, z]: Corner): [number, number] => [x * cosTurn - z * sinTurn, (x * sinTurn + z * cosTurn) * sinTilt - y * cosTilt];
  const near = (b: { x: number; z: number }) => b.x * sinTurn + b.z * cosTurn;

  const g = plan.ground;
  const island = grow(g, SHORE);
  const detailed = plan.buildings.length <= MOST_WITH_WINDOWS;
  const planted = detailed ? plantTrees(plan, 900) : [];
  const points = [...cornersOf(grow(g, SHORE * 0.8), 0), ...plan.buildings.flatMap((b) => cornersOf(footprint(b), b.kind === "house" ? ridgeOf(b) : b.h)), ...planted.map((t): Corner => [t.x, t.size * 1.5, t.z])].map(flat);
  const [left, right] = [Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[0]))];
  const [top, bottom] = [Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1]))];
  const scale = Math.min(width / (right - left), height / (bottom - top));
  const toPaper = (corner: Corner): string => {
    const [x, y] = flat(corner);
    return `${((x - (left + right) / 2) * scale + width / 2).toFixed(1)} ${((y - (top + bottom) / 2) * scale + height / 2).toFixed(1)}`;
  };
  const shape = (corners: Corner[], fill: string) => `<path d="M${corners.map(toPaper).join("L")}Z" fill="${fill}"/>`;
  const flatRect = (r: Rect, fill: string, y = 0) => shape(cornersOf(r, y), fill);

  const waves = [9, 6, 3].map((out, i) => `<path d="M${cornersOf(grow(island, out), 0).map(toPaper).join("L")}Z" fill="${NIGHT.wave}" opacity="${0.22 + i * 0.16}" stroke="${NIGHT.wave}" stroke-width="${(SHORE * scale * 1.6).toFixed(1)}" stroke-linejoin="round"/>`);
  const ground = [
    `<path d="M${cornersOf(grow(g, SHORE * 0.55), 0).map(toPaper).join("L")}Z" fill="${NIGHT.grass}" stroke="${NIGHT.grass}" stroke-width="${(SHORE * scale * 0.9).toFixed(1)}" stroke-linejoin="round"/>`,
    flatRect(g, NIGHT.street),
    ...plan.districts.flatMap((d) => [d.park ? flatRect(d.park, NIGHT.grass) : "", flatRect(d.rect, NIGHT.pavement)]),
  ];

  const trees = planted.map((t) => ({ near: near(t), svg: tree(t) }));
  function tree({ x, z, size }: { x: number; z: number; size: number }): string {
    const [a, b, c] = [toPaper([x - size * 0.4, 0, z]), toPaper([x + size * 0.4, 0, z]), toPaper([x, size * 1.5, z])];
    return `<path d="M${a}L${b}L${c}Z" fill="${NIGHT.tree}"/>`;
  }

  const buildings = plan.buildings.map((b) => ({ near: near(b), svg: building(b) }));
  function building(b: Building): string {
    const { x, z, w, d } = footprint(b);
    const color = colorOf(b.file.language);
    // Only two walls face the viewer. The light comes from the left, so the right one is darker.
    const wallColor = blend(NIGHT.plaster, color, 0.3);
    const front: Corner[] = [[x, 0, z + d], [x + w, 0, z + d], [x + w, b.h, z + d], [x, b.h, z + d]];
    const side: Corner[] = [[x + w, 0, z + d], [x + w, 0, z], [x + w, b.h, z], [x + w, b.h, z + d]];
    const parts = [shape(front, wallColor), shape(side, blend(wallColor, NIGHT.shadow, 0.42))];
    if (detailed) parts.push(windows(b, front, w), windows(b, side, d));
    else if (b.index % 3 === 0) parts.push(glow(b, front)); // from far away, a few lights are enough
    if (b.kind === "house") {
      // A pitched roof: two slopes that meet above the middle.
      const ridge = ridgeOf(b), middle = x + w / 2;
      parts.push(shape([[x, b.h, z + d], [x + w, b.h, z + d], [middle, ridge, z + d]], wallColor));
      parts.push(shape([[x, b.h, z], [x, b.h, z + d], [middle, ridge, z + d], [middle, ridge, z]], blend(NIGHT.plaster, color, 0.75)));
      parts.push(shape([[x + w, b.h, z], [x + w, b.h, z + d], [middle, ridge, z + d], [middle, ridge, z]], blend(NIGHT.plaster, color, 0.55)));
    } else parts.push(shape(cornersOf(footprint(b), b.h), blend(NIGHT.plaster, color, 0.72)));
    return parts.join("");
  }

  /** A row of windows is one dashed line along the wall, which keeps the picture small. */
  function windows(b: Building, [from, to]: Corner[], long: number): string {
    const rows = b.kind === "kiosk" ? 0 : Math.min(40, b.rows || Math.floor(b.h / 0.8));
    const columns = Math.floor(long / 0.46);
    if (!rows || !columns) return "";
    const row = b.h / rows;
    const [x1, y1] = flat(from), [x2, y2] = flat(to);
    const step = (Math.hypot(x2 - x1, y2 - y1) * scale) / columns;
    const line = (n: number) => `M${toPaper([from[0], row * (n + 0.5), from[2]])}L${toPaper([to[0], row * (n + 0.5), to[2]])}`;
    // Some floors are awake and some are asleep. The same file always looks the same.
    const lit: string[] = [], dark: string[] = [];
    for (let n = 0; n < rows; n++) ((b.index * 7 + n * 13 + (n * n) % 5) % 10 < 4 ? lit : dark).push(line(n));
    const style = `fill="none" stroke-width="${Math.max(0.5, Math.min(row * 0.46, 0.42) * cosTilt * scale).toFixed(1)}" stroke-dasharray="${(step * 0.5).toFixed(1)} ${(step * 0.5).toFixed(1)}" stroke-dashoffset="${(step * -0.25).toFixed(1)}"`;
    return (dark.length ? `<path d="${dark.join("")}" stroke="${NIGHT.dark}" ${style}/>` : "") + (lit.length ? `<path d="${lit.join("")}" stroke="${NIGHT.window}" ${style}/>` : "");
  }

  function glow(b: Building, [from, to]: Corner[]): string {
    const height = b.h * (0.35 + ((b.index * 7) % 5) / 10);
    return `<path d="M${toPaper([from[0] + 0.3, height, from[2]])}L${toPaper([to[0] - 0.3, height, to[2]])}" stroke="${NIGHT.window}" stroke-width="1.6" stroke-dasharray="1.6 1.2"/>`;
  }

  const standing = [...trees, ...buildings].sort((a, b) => a.near - b.near).map((s) => s.svg);
  return [...waves, ...ground, ...standing].join("");
}

export const SEA = NIGHT.sea;

/** How high the roof of a house reaches. */
const ridgeOf = (b: Building) => b.h + Math.min(b.w, 2.4) * 0.42;
const footprint = (b: Building): Rect => ({ x: b.x - b.w / 2, z: b.z - b.d / 2, w: b.w, d: b.d });
const grow = (r: Rect, by: number): Rect => ({ x: r.x - by, z: r.z - by, w: r.w + by * 2, d: r.d + by * 2 });
const cornersOf = ({ x, z, w, d }: Rect, y: number): Corner[] => [[x, y, z], [x + w, y, z], [x + w, y, z + d], [x, y, z + d]];

/** Mixes two colours like "#4b8bbe". 0 gives the first, 1 the second. */
function blend(a: string, b: string, amount: number): string {
  const part = (color: string, at: number) => parseInt(color.slice(at, at + 2), 16);
  return `#${[1, 3, 5].map((at) => Math.round(part(a, at) + (part(b, at) - part(a, at)) * amount).toString(16).padStart(2, "0")).join("")}`;
}
