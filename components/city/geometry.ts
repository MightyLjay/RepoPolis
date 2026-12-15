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

/** Most code files: a block with a small machine room on the roof. */
export function officeShape(): BufferGeometry {
  return new ShapeBuilder()
    .box([-0.5, 0, -0.5], [0.5, 1, 0.5])
    .box([0.12, 1, -0.18], [0.12, 1, -0.18], [0, 0, 0], [0.5, 0.28, 0.42])
    .build();
}

/** Long files: the upper part steps back, like real towers, and carries a mast. */
export function towerShape(): BufferGeometry {
  return new ShapeBuilder()
    .box([-0.5, 0, -0.5], [0.5, 0.34, 0.5])
    .box([-0.42, 0.34, -0.42], [0.42, 0.86, 0.42])
    .box([-0.3, 0.86, -0.3], [0.3, 1, 0.3])
    .box([0, 1, 0], [0, 1, 0], [-0.05, 0, -0.05], [0.05, 1.5, 0.05])
    .build();
}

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

/** Copies a shape so each use can have its own per-building data. */
export function instanced(shape: BufferGeometry): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute);
  return geometry;
}
