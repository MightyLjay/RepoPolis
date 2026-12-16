// The shapes used in the city. Each shape is made once and repeated for every building.
//
// Every corner has two parts: `position`, which stretches with the building, and `fixed`, a distance
// in real units that doesn't. That way a roof overhang is just as thick on a shed as on a tower.
import { BufferGeometry, Float32BufferAttribute, InstancedBufferGeometry } from "three";

type Vec3 = [number, number, number];

class ShapeBuilder {
  private position: number[] = [];
  private fixed: number[] = [];
  private normal: number[] = [];

  /** Adds a flat face with corners in counter-clockwise order, seen from outside. */
  face(corners: Vec3[], fixed: Vec3[], normal: Vec3) {
    for (let i = 1; i < corners.length - 1; i++) {
      for (const c of [0, i, i + 1]) {
        this.position.push(...corners[c]);
        this.fixed.push(...fixed[c]);
        this.normal.push(...normal);
      }
    }
  }

  /** A box without its bottom, which nobody can see. */
  box(min: Vec3, max: Vec3, fixedMin: Vec3 = [0, 0, 0], fixedMax: Vec3 = [0, 0, 0]) {
    const corner = (x: 0 | 1, y: 0 | 1, z: 0 | 1): [Vec3, Vec3] => [
      [x ? max[0] : min[0], y ? max[1] : min[1], z ? max[2] : min[2]],
      [x ? fixedMax[0] : fixedMin[0], y ? fixedMax[1] : fixedMin[1], z ? fixedMax[2] : fixedMin[2]],
    ];
    const side = (points: [Vec3, Vec3][], normal: Vec3) => this.face(points.map((p) => p[0]), points.map((p) => p[1]), normal);
    side([corner(0, 0, 1), corner(1, 0, 1), corner(1, 1, 1), corner(0, 1, 1)], [0, 0, 1]);
    side([corner(1, 0, 0), corner(0, 0, 0), corner(0, 1, 0), corner(1, 1, 0)], [0, 0, -1]);
    side([corner(1, 0, 1), corner(1, 0, 0), corner(1, 1, 0), corner(1, 1, 1)], [1, 0, 0]);
    side([corner(0, 0, 0), corner(0, 0, 1), corner(0, 1, 1), corner(0, 1, 0)], [-1, 0, 0]);
    side([corner(0, 1, 1), corner(1, 1, 1), corner(1, 1, 0), corner(0, 1, 0)], [0, 1, 0]);
    return this;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.position, 3));
    geometry.setAttribute("fixedPart", new Float32BufferAttribute(this.fixed, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normal, 3));
    return geometry;
  }
}

/** A low wall around a flat roof. The box it stands on can be smaller than the whole building. */
function parapet(b: ShapeBuilder, half: number, y: number, high = 0.16, thick = 0.1) {
  b.box([-half, y, -half], [half, y, -half], [0, 0, 0], [0, high, thick]);
  b.box([-half, y, half], [half, y, half], [0, 0, -thick], [0, high, 0]);
  b.box([-half, y, -half], [-half, y, half], [0, 0, thick], [thick, high, -thick]);
  b.box([half, y, -half], [half, y, half], [-thick, 0, thick], [0, high, -thick]);
}

/** A block whose corners are cut off, so it has eight walls. Walls lean in when `top` is smaller. */
function octagon(b: ShapeBuilder, bottom: number, top: number, from: number, to: number) {
  const ring = (half: number, y: number): Vec3[] => {
    const cut = half * 0.46;
    return [[half, y, cut], [cut, y, half], [-cut, y, half], [-half, y, cut], [-half, y, -cut], [-cut, y, -half], [cut, y, -half], [half, y, -cut]];
  };
  const low = ring(bottom, from), high = ring(top, to);
  const none: Vec3 = [0, 0, 0];
  low.forEach((a, i) => {
    const n = (i + 1) % 8;
    const angle = ((i + 0.5) * Math.PI) / 4;
    b.face([low[n], a, high[i], high[n]], [none, none, none, none], [Math.cos(angle), 0, Math.sin(angle)]);
  });
  b.face([...high].reverse(), high.map(() => none), [0, 1, 0]);
}

// Four styles. Every district uses one of them. They fill the same box, so height and width keep
// their meaning: lines of code, and how many files use it.

/** A block with a small machine room on the roof. */
function plainOffice(): BufferGeometry {
  return new ShapeBuilder()
    .box([-0.5, 0, -0.5], [0.5, 1, 0.5])
    .box([0.12, 1, -0.18], [0.12, 1, -0.18], [0, 0, 0], [0.5, 0.28, 0.42])
    .build();
}

/** Two heights, with a roof terrace on the lower one. */
function terraceOffice(): BufferGeometry {
  return new ShapeBuilder()
    .box([-0.5, 0, -0.5], [0.5, 0.7, 0.5])
    .box([-0.5, 0.7, -0.5], [0.06, 1, 0.5])
    .box([0.3, 0.7, 0.1], [0.3, 0.7, 0.1], [-0.16, 0, -0.16], [0.16, 0.2, 0.16])
    .build();
}

/** A flat roof with a low wall around it, and two air conditioners. */
function walledOffice(): BufferGeometry {
  const b = new ShapeBuilder().box([-0.5, 0, -0.5], [0.5, 1, 0.5]);
  parapet(b, 0.5, 1);
  return b
    .box([-0.2, 1, 0.16], [-0.2, 1, 0.16], [-0.17, 0, -0.13], [0.17, 0.2, 0.13])
    .box([0.2, 1, -0.14], [0.2, 1, -0.14], [-0.17, 0, -0.13], [0.17, 0.2, 0.13])
    .build();
}

/** Eight walls and a small round hall on top. */
function eightSidedOffice(): BufferGeometry {
  const b = new ShapeBuilder();
  octagon(b, 0.5, 0.5, 0, 0.9);
  octagon(b, 0.36, 0.36, 0.9, 1);
  return b.build();
}

/** The upper part steps back twice, and carries a mast. */
function steppedTower(): BufferGeometry {
  return new ShapeBuilder()
    .box([-0.5, 0, -0.5], [0.5, 0.34, 0.5])
    .box([-0.42, 0.34, -0.42], [0.42, 0.86, 0.42])
    .box([-0.3, 0.86, -0.3], [0.3, 1, 0.3])
    .box([0, 1, 0], [0, 1, 0], [-0.05, 0, -0.05], [0.05, 1.5, 0.05])
    .build();
}

/** Two slabs side by side, one a little taller. */
function twinTower(): BufferGeometry {
  return new ShapeBuilder()
    .box([-0.5, 0, -0.5], [0.5, 0.12, 0.5])
    .box([-0.46, 0.12, -0.46], [0.02, 1, 0.46])
    .box([0.06, 0.12, -0.4], [0.46, 0.87, 0.4])
    .box([-0.22, 1, 0], [-0.22, 1, 0], [-0.2, 0, -0.3], [0.2, 0.3, 0.3])
    .build();
}

/** A straight tower with a crown: a wall that stands above the roof. */
function crownedTower(): BufferGeometry {
  const b = new ShapeBuilder().box([-0.5, 0, -0.5], [0.5, 0.08, 0.5]).box([-0.44, 0.08, -0.44], [0.44, 1, 0.44]);
  parapet(b, 0.44, 1, 0.55, 0.12);
  return b.box([0, 1, 0], [0, 1, 0], [-0.3, 0, -0.3], [0.3, 0.4, 0.3]).build();
}

/** Eight walls that lean in towards the top, like a lighthouse. */
function taperedTower(): BufferGeometry {
  const b = new ShapeBuilder();
  octagon(b, 0.5, 0.42, 0, 0.8);
  octagon(b, 0.34, 0.3, 0.8, 0.95);
  octagon(b, 0.18, 0.14, 0.95, 1);
  return b.box([0, 1, 0], [0, 1, 0], [-0.04, 0, -0.04], [0.04, 1.1, 0.04]).build();
}

export const OFFICE_SHAPES = [plainOffice, terraceOffice, walledOffice, eightSidedOffice];
export const TOWER_SHAPES = [steppedTower, twinTower, crownedTower, taperedTower];

/** Height of a pitched roof. The same on every house, however tall. */
const ROOF = 0.75;

/** Documents: a house with a pitched roof. */
export function houseShape(): BufferGeometry {
  const b = new ShapeBuilder().box([-0.5, 0, -0.5], [0.5, 1, 0.5]);
  const eave = 0.12;
  const left: [Vec3, Vec3][] = [[[-0.5, 1, 0.5], [-eave, -0.08, eave]], [[0, 1, 0.5], [0, ROOF, eave]], [[0, 1, -0.5], [0, ROOF, -eave]], [[-0.5, 1, -0.5], [-eave, -0.08, -eave]]];
  const right: [Vec3, Vec3][] = [[[0, 1, 0.5], [0, ROOF, eave]], [[0.5, 1, 0.5], [eave, -0.08, eave]], [[0.5, 1, -0.5], [eave, -0.08, -eave]], [[0, 1, -0.5], [0, ROOF, -eave]]];
  b.face(left.map((p) => p[0]), left.map((p) => p[1]), [-0.7, 0.7, 0]);
  b.face(right.map((p) => p[0]), right.map((p) => p[1]), [0.7, 0.7, 0]);
  // The triangles under the roof at both ends.
  const none: Vec3 = [0, 0, 0];
  const ridge: Vec3 = [0, ROOF - 0.06, 0];
  b.face([[-0.5, 1, 0.5], [0.5, 1, 0.5], [0, 1, 0.5]], [none, none, ridge], [0, 0, 1]);
  b.face([[0.5, 1, -0.5], [-0.5, 1, -0.5], [0, 1, -0.5]], [none, none, ridge], [0, 0, -1]);
  return b.build();
}

/** Settings and data files: a low workshop with a saw-tooth roof. */
export function workshopShape(): BufferGeometry {
  const b = new ShapeBuilder().box([-0.5, 0, -0.5], [0.5, 1, 0.5]);
  const none: Vec3 = [0, 0, 0];
  const up: Vec3 = [0, 0.42, 0];
  for (const [from, to] of [[-0.5, 0], [0, 0.5]]) {
    b.face([[from, 1, 0.5], [to, 1, 0.5], [to, 1, -0.5], [from, 1, -0.5]], [none, up, up, none], [-0.5, 0.8, 0]);
    b.face([[to, 1, 0.5], [to, 1, -0.5], [to, 1, -0.5], [to, 1, 0.5]], [none, none, up, up], [1, 0, 0]);
    b.face([[from, 1, 0.5], [to, 1, 0.5], [to, 1, 0.5]], [none, none, up], [0, 0, 1]);
    b.face([[to, 1, -0.5], [from, 1, -0.5], [to, 1, -0.5]], [none, none, up], [0, 0, -1]);
  }
  return b.build();
}

/** Images, fonts, video and sound: a billboard on a low base. */
export function kioskShape(): BufferGeometry {
  return new ShapeBuilder()
    .box([-0.5, 0, -0.5], [0.5, 0.16, 0.5])
    .box([-0.46, 0.3, 0], [0.46, 1.5, 0], [0, 0, -0.05], [0, 0, 0.05])
    .box([0, 0, 0], [0, 0.3, 0], [-0.05, 0, -0.04], [0.05, 0, 0.04])
    .build();
}

/** A block with rounded corners of a fixed size. Used for pavements and the island. */
export function roundedBlock(radius: number, steps = 5): BufferGeometry {
  const b = new ShapeBuilder();
  const outline: { at: Vec3; fixed: Vec3; normal: Vec3 }[] = [];
  for (const [sx, sz, start] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= steps; i++) {
      const angle = ((start + i / steps) * Math.PI) / 2;
      const x = Math.cos(angle), z = Math.sin(angle);
      outline.push({ at: [sx * 0.5, 0, sz * 0.5], fixed: [radius * (x - sx), 0, radius * (z - sz)], normal: [x, 0, z] });
    }
  }
  const top = (p: Vec3): Vec3 => [p[0], 1, p[2]];
  const reversed = [...outline].reverse(); // so the top faces up
  b.face(reversed.map((o) => top(o.at)), reversed.map((o) => o.fixed), [0, 1, 0]);
  outline.forEach((a, i) => {
    const c = outline[(i + 1) % outline.length];
    b.face([c.at, a.at, top(a.at), top(c.at)], [c.fixed, a.fixed, a.fixed, c.fixed], a.normal);
  });
  return b.build();
}

/** A box that stands on the ground, one unit in every direction. */
export function unitBox(): BufferGeometry {
  return new ShapeBuilder().box([-0.5, 0, -0.5], [0.5, 1, 0.5]).build();
}

/** Copies a shape so each use can have its own per-building data. */
export function instanced(shape: BufferGeometry): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute);
  return geometry;
}
