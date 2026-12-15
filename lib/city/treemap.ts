// Squarified treemap: fills a rectangle with smaller ones, sized by weight and as square as possible.
// Long thin plots would make poor districts, and plain row-by-row splitting produces lots of them.
// Method: Bruls, Huizing and van Wijk, "Squarified Treemaps" (2000).

/** A rectangle on the ground. x and z are its corner with the lowest values. */
export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

/** One rectangle per weight, in the same order as the weights. */
export function treemap(weights: number[], area: Rect): Rect[] {
  const out: Rect[] = new Array(weights.length);
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (!weights.length || total <= 0) return out.fill(area);

  const scale = (area.w * area.d) / total;
  // The method only gives good shapes when it starts with the biggest.
  const order = weights.map((w, index) => ({ index, size: w * scale })).sort((a, b) => b.size - a.size);
  let free = { ...area };
  let row: typeof order = [];

  const placeRow = () => {
    const sum = row.reduce((n, item) => n + item.size, 0);
    const alongZ = free.w >= free.d; // a column on the left of a wide space, or a strip along a tall one
    const thickness = sum / (alongZ ? free.d : free.w);
    let offset = 0;
    for (const { index, size } of row) {
      const length = size / thickness;
      out[index] = alongZ
        ? { x: free.x, z: free.z + offset, w: thickness, d: length }
        : { x: free.x + offset, z: free.z, w: length, d: thickness };
      offset += length;
    }
    free = alongZ
      ? { x: free.x + thickness, z: free.z, w: free.w - thickness, d: free.d }
      : { x: free.x, z: free.z + thickness, w: free.w, d: free.d - thickness };
    row = [];
  };

  for (const item of order) {
    const side = Math.min(free.w, free.d);
    // Keep adding to the row while that makes its worst shape better, then start a new one.
    if (row.length && worstShape([...row, item].map((r) => r.size), side) > worstShape(row.map((r) => r.size), side)) placeRow();
    row.push(item);
  }
  placeRow();
  return out;
}

/** How stretched the worst rectangle in a row would be. 1 is a perfect square. */
function worstShape(sizes: number[], side: number): number {
  const sum = sizes.reduce((n, s) => n + s, 0);
  const thickness = sum / side;
  return Math.max(...sizes.map((s) => Math.max(thickness / (s / thickness), s / thickness / thickness)));
}

/** Shrinks a rectangle on every side, but never to less than 40% of its size. */
export function inset(r: Rect, by: number): Rect {
  const x = Math.min(by, r.w * 0.3);
  const z = Math.min(by, r.d * 0.3);
  return { x: r.x + x, z: r.z + z, w: r.w - 2 * x, d: r.d - 2 * z };
}

export const centerOf = (r: Rect) => ({ x: r.x + r.w / 2, z: r.z + r.d / 2 });
