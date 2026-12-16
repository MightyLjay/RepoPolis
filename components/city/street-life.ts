// The things that make the streets and the sea feel lived in: lamps, sailboats, and the soft shadow
// under every building. Nothing here means anything, so it stays quiet and small.
import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Aside } from "../../lib/city/floors.ts";
import { PAVEMENT_TOP, type CityPlan } from "../../lib/city/layout.ts";
import { SHORE, placeLamps, randomFrom } from "../../lib/city/scenery.ts";
import type { SharedUniforms } from "./buildings.ts";
import { createPatches } from "./glow.ts";
import { LAMP } from "./theme.ts";

export interface StreetLife {
  group: Object3D;
  /** Takes away the shadow under buildings that made way for an open one. */
  makeWay: (aside: Aside) => void;
  dispose: () => void;
}

export function createStreetLife(plan: CityPlan, uniforms: SharedUniforms): StreetLife {
  const group = new Object3D();
  const trash: { dispose: () => void }[] = [];

  // --- Soft shadows where buildings meet the pavement, so they stand on it instead of floating ---
  const shadows = createPatches(
    plan.buildings.map((b) => ({ x: b.x, z: b.z, w: b.w * 0.96, d: b.d * 0.96, reach: 0.42 })),
    uniforms, { color: "#0a2230", strength: "0.5", light: false },
  );
  group.add(shadows.mesh);
  trash.push(shadows);

  // --- Street lamps. They dim while an answer is open, so its buildings stay the brightest ---
  const lamps = placeLamps(plan);
  const pole = new BoxGeometry(0.045, 1.05, 0.045).translate(0, 0.52, 0);
  const head = new BoxGeometry(0.2, 0.06, 0.12).translate(0, 1.06, 0);
  const lampShape = mergeGeometries([pole, head]);
  pole.dispose();
  head.dispose();
  const metal = new MeshLambertMaterial({ color: "#5b6b73" });
  metal.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vUp; uniform float uGrow; uniform float uFar;")
      .replace("#include <begin_vertex>", "vUp = position.y; vec3 transformed = position * vec3(1.0, smoothstep(0.75, 1.0, uGrow) * (1.0 - uFar), 1.0);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vUp; uniform float uNight; uniform vec3 uLamp; uniform float uFocus;")
      .replace("#include <emissivemap_fragment>", "if (vUp > 1.0) totalEmissiveRadiance += mix(uLamp, vec3(1.0), 0.35) * uNight * 1.6 * (1.0 - 0.6 * uFocus);");
  };
  const lampMesh = new InstancedMesh(lampShape, metal, lamps.length);
  const matrix = new Matrix4();
  lamps.forEach((l, i) => lampMesh.setMatrixAt(i, matrix.makeTranslation(l.x, PAVEMENT_TOP, l.z)));
  lampMesh.frustumCulled = false;
  const pools = createPatches(
    lamps.map((l) => ({ ...l, w: 0, d: 0, reach: 2.7 })),
    uniforms, { color: "#ffb85a", strength: "uNight * 0.62 * (1.0 - 0.8 * uFocus)", light: true },
  );
  if (lamps.length) group.add(lampMesh, pools.mesh);
  trash.push(lampShape, metal, lampMesh, pools);

  const boats = createBoats(plan, uniforms);
  group.add(boats.mesh);
  trash.push(boats);

  const makeWay = (aside: Aside) => {
    plan.buildings.forEach((b, i) => {
      const size = aside.get(b.index) === 2 ? 0 : 1;
      shadows.mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(b.x, PAVEMENT_TOP + 0.012, b.z));
    });
    shadows.mesh.instanceMatrix.needsUpdate = true;
  };

  return { group, makeWay, dispose: () => trash.forEach((t) => t.dispose()) };
}

/** Warm light on the ground around the buildings that answer a question. */
export function createAnswerGlow(plan: CityPlan, lit: Set<number>, uniforms: SharedUniforms) {
  return createPatches(
    [...lit].map((i) => plan.buildings[i]).map((b) => ({ x: b.x, z: b.z, w: b.w, d: b.d, reach: 3.4 })),
    uniforms, { color: `#${LAMP.getHexString()}`, strength: "uFocus * mix(0.16, 0.6, uNight)", light: true, height: PAVEMENT_TOP + 0.02 },
  );
}

/** A few sailboats that circle the island. They tip a little, like real ones. */
function createBoats(plan: CityPlan, uniforms: SharedUniforms): { mesh: InstancedMesh; dispose: () => void } {
  const random = randomFrom(plan.buildings.length + 11);
  const shape = boatShape();
  const total = 5;
  const course = new Float32Array(total * 4), look = new Float32Array(total * 4);
  const sails = ["#ffffff", "#f7f3e4", "#e2584a", "#ffffff", "#f2c14e"];
  const color = new Color();
  for (let i = 0; i < total; i++) {
    // This ellipse passes just outside the island's corners, however wide or deep the city is.
    const out = 3 + i * 2.6 + random() * 1.5;
    course.set([(plan.ground.w / 2 + SHORE) * 1.36 + out, (plan.ground.d / 2 + SHORE) * 1.36 + out, (i + random() * 0.6) / total * Math.PI * 2, (i % 2 ? -1 : 1) * (0.75 + random() * 0.4)], i * 4);
    look.set([...color.set(sails[i]).toArray(), Math.min(2.6, Math.max(1, plan.radius / 34))], i * 4);
  }
  shape.setAttribute("aCourse", new InstancedBufferAttribute(course, 4));
  shape.setAttribute("aLook", new InstancedBufferAttribute(look, 4));
  const material = new MeshLambertMaterial({ flatShading: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute vec4 aCourse; attribute vec4 aLook; attribute float aPart; uniform float uTime; uniform float uGrow;
        varying vec3 vPaint; varying float vPart;`)
      .replace("#include <begin_vertex>", /* glsl */ `
        // aCourse: width and depth of the round trip, where it starts, and how fast it goes.
        float angle = aCourse.z + uTime * aCourse.w / length(aCourse.xy);
        vec2 place = aCourse.xy * vec2(cos(angle), sin(angle));
        vec2 heading = normalize(aCourse.xy * vec2(-sin(angle), cos(angle)) * sign(aCourse.w));
        float tip = 0.12 * sin(uTime * 0.9 + aCourse.z * 5.0);
        vec3 p = position * aLook.w;
        p = vec3(p.x, p.y, p.z + p.y * (0.16 + tip)); // leaning with the wind
        vec2 flat_ = place + heading * p.x + vec2(-heading.y, heading.x) * p.z;
        vec3 transformed = vec3(flat_.x, p.y - 0.92 + 0.05 * sin(uTime * 1.3 + aCourse.z * 9.0), flat_.y);
        transformed.y -= (1.0 - smoothstep(0.5, 1.0, uGrow)) * 6.0;
        vPaint = aLook.rgb; vPart = aPart;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPaint; varying float vPart; uniform float uNight; uniform vec3 uLamp;")
      .replace("#include <color_fragment>", "diffuseColor.rgb = vPart > 1.5 ? vPaint : vPart > 0.5 ? vec3(0.42, 0.3, 0.2) : vec3(0.93, 0.93, 0.9);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += (vPart > 1.5 ? vPaint * uLamp * 0.4 : vec3(0.0)) * uNight;"); // a lantern behind the sail
  };
  const mesh = new InstancedMesh(shape, material, total);
  for (let i = 0; i < total; i++) mesh.setMatrixAt(i, new Matrix4());
  mesh.frustumCulled = false;
  return { mesh, dispose: () => { shape.dispose(); material.dispose(); mesh.dispose(); } };
}

/** Hull (0), mast (1) and sails (2). The boat points along +x. */
function boatShape(): BufferGeometry {
  const points: number[] = [], part: number[] = [];
  const triangle = (kind: number, ...corners: number[][]) => corners.forEach((c) => { points.push(...c); part.push(kind); });
  const quad = (kind: number, a: number[], b: number[], c: number[], d: number[]) => { triangle(kind, a, b, c); triangle(kind, a, c, d); };
  // Deck corners, and a narrower bottom.
  const bow = [1, 0.34, 0], left = [0.1, 0.3, -0.32], right = [0.1, 0.3, 0.32], backLeft = [-0.8, 0.32, -0.24], backRight = [-0.8, 0.32, 0.24];
  const keelFront = [0.7, 0, 0], keelBack = [-0.65, 0, 0];
  triangle(0, bow, left, keelFront); quad(0, left, backLeft, keelBack, keelFront); triangle(0, bow, keelFront, right); quad(0, right, keelFront, keelBack, backRight);
  triangle(0, backLeft, backRight, keelBack);
  triangle(1, bow, right, left); quad(1, left, right, backRight, backLeft); // the wooden deck
  for (const [x, z] of [[0.03, 0], [0, 0.03]]) quad(1, [0.12 - x, 0.3, -z], [0.12 + x, 0.3, z], [0.12 + x, 2.3, z], [0.12 - x, 2.3, -z]);
  // Both sides of each sail, because a triangle is invisible from behind.
  for (const sail of [[[0.06, 0.5, 0.02], [0.06, 2.2, 0.02], [-0.85, 0.5, 0.14]], [[0.2, 0.5, 0.02], [0.18, 2, 0.02], [0.9, 0.46, 0.1]]]) {
    triangle(2, ...sail);
    triangle(2, sail[0], sail[2], sail[1]);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(points, 3));
  shape.setAttribute("aPart", new Float32BufferAttribute(part, 1));
  shape.computeVertexNormals();
  return shape;
}
