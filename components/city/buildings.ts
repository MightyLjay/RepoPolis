// Draws every building with one draw call per shape. Windows, lights and roof edges are painted by a
// small shader, so a tower with 300 windows costs as much as a plain box.
import { Color, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshDepthMaterial, MeshLambertMaterial, Object3D, RGBADepthPacking, type BufferGeometry, type IUniform, type WebGLProgramParametersWithUniforms } from "three";
import { colorOf } from "../../lib/city/colors.ts";
import type { Building, CityPlan } from "../../lib/city/layout.ts";
import { OFFICE_SHAPES, TOWER_SHAPES, houseShape, instanced, kioskShape, workshopShape } from "./geometry.ts";
import { LAMP, THEME, mix } from "./theme.ts";

const TOWER_FROM = 10;

export interface SharedUniforms {
  uNight: IUniform<number>;
  /** 0 = ground level, 1 = full height. Runs from 0 to 1 when the city first appears. */
  uGrow: IUniform<number>;
  /** 0 = buildings, 1 = only simple district blocks, when you're far away. */
  uFar: IUniform<number>;
  uTime: IUniform<number>;
  /** 1 while an answer is open, so everything that isn't part of it can step back. */
  uFocus: IUniform<number>;
  uRadius: IUniform<number>;
  uPlaster: IUniform<Color>;
  uGlass: IUniform<Color>;
  uLamp: IUniform<Color>;
}

export function createUniforms(radius: number): SharedUniforms {
  return {
    uNight: { value: 0 }, uGrow: { value: 0 }, uFar: { value: 0 }, uTime: { value: 0 }, uFocus: { value: 0 }, uRadius: { value: radius },
    uPlaster: { value: mix(THEME.plaster, 0) }, uGlass: { value: mix(THEME.glass, 0) }, uLamp: { value: LAMP.clone() },
  };
}

// Buildings near the middle rise first. They sink again when you zoom far out.
const GROW = /* glsl */ `
  uniform float uGrow; uniform float uFar; uniform float uRadius;
  float growth(vec2 center) {
    float delay = length(center) / uRadius * 0.55;
    float t = clamp((uGrow - delay) / 0.45, 0.0, 1.0);
    float up = 1.0 - pow(1.0 - t, 3.0);
    return up * (1.0 - uFar);
  }`;

const VERTEX_HEAD = /* glsl */ `
  attribute vec3 fixedPart; attribute vec3 aSize; attribute vec3 aColor; attribute vec4 aInfo; attribute float aLit;
  varying vec3 vLocal; varying vec3 vSize; varying vec3 vPaint; varying vec4 vInfo; varying float vLit;
  ${GROW}`;

const VERTEX_BODY = /* glsl */ `
  vLocal = position * aSize + fixedPart;
  vSize = aSize; vPaint = aColor; vInfo = aInfo; vLit = aLit;
  vec3 transformed = vLocal;
  // While an answer is open, buildings that aren't part of it sink into the ground. Same sum as sunkHeight().
  float sunk = smoothstep(0.5, 1.0, -aLit);
  transformed.y -= sunk * (aSize.y - min(aSize.y, 1.0 + aSize.y * 0.12));
  transformed.y *= growth(instanceMatrix[3].xz);`;

const FRAGMENT_HEAD = /* glsl */ `
  uniform float uNight; uniform float uTime; uniform vec3 uPlaster; uniform vec3 uGlass; uniform vec3 uLamp;
  varying vec3 vLocal; varying vec3 vSize; varying vec3 vPaint; varying vec4 vInfo; varying float vLit;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`;

// vInfo: x = rows of windows, y = a random number, z = 1 for estimated files, w = kind (0 office, 1 house, 2 workshop, 3 kiosk)
const FRAGMENT_COLOR = /* glsl */ `
  vec3 facing = normalize(cross(dFdx(vLocal), dFdy(vLocal)));
  bool wall = abs(facing.y) < 0.35;
  bool facesX = abs(facing.x) > abs(facing.z);
  float across = facesX ? vLocal.z : vLocal.x;
  float width = facesX ? vSize.z : vSize.x;
  float windows = 0.0; float lamp = 0.0;

  vec3 wallColor = mix(uPlaster, vPaint, 0.38);
  vec3 roofColor = mix(uPlaster, vPaint, 0.9 - 0.1 * uNight);
  vec3 paint = wall ? wallColor : roofColor;

  if (vInfo.w > 2.5) {
    paint = vLocal.y > 0.2 ? mix(uPlaster, vPaint, 0.85) : uPlaster; // the billboard itself
  } else if (wall && vLocal.y < vSize.y) {
    float rowHeight = vInfo.x > 0.0 ? vSize.y / vInfo.x : vSize.y / max(1.0, floor(vSize.y / 0.8));
    float columns = max(1.0, floor(width / 0.46));
    vec2 grid = vec2((across / width + 0.5) * columns, vLocal.y / rowHeight);
    vec2 cell = fract(grid);
    vec2 soft = fwidth(grid) * 0.75 + 0.001;
    // Houses and workshops get a few small windows, offices get full rows.
    vec4 frame = vInfo.w > 0.5 ? vec4(0.3, 0.7, 0.36, 0.74) : vec4(0.18, 0.82, 0.3, 0.8);
    // A file with two long functions has two high floors. Its windows stay a normal size.
    frame.w = min(frame.w, frame.z + 0.5 / rowHeight);
    vec2 in_ = smoothstep(frame.xz - soft, frame.xz + soft, cell) * (1.0 - smoothstep(frame.yw - soft, frame.yw + soft, cell));
    // From far away the windows would flicker, so fade them into an average shade.
    float sharp = 1.0 - smoothstep(0.35, 0.9, max(soft.x, soft.y));
    float ratio = (frame.y - frame.x) * (frame.w - frame.z);
    windows = mix(ratio, in_.x * in_.y, sharp) * (vInfo.x > 0.0 ? 1.0 : 0.55);
    if (vInfo.w > 1.5) {
      // Workshops have no windows, only metal panels and a wide door.
      windows = 0.0;
      float panel = abs(fract(across * 2.2) - 0.5);
      float seam = fwidth(across * 2.2);
      paint *= 1.0 - 0.1 * smoothstep(0.42 - seam, 0.42 + seam, panel) * (1.0 - smoothstep(0.2, 0.6, seam));
      float door = step(abs(across), min(0.42, width * 0.28)) * step(vLocal.y, 0.62);
      paint = mix(paint, uGlass, door * 0.7);
      lamp = door * step(0.6, hash(vec3(vInfo.y * 57.0, facing.x, facing.z))) * 0.5;
    }
    float someone = hash(vec3(floor(grid), vInfo.y * 91.7 + (facesX ? 3.0 : 7.0) + sign(facing.x + facing.z)));
    float share = clamp(0.3 + 0.7 * max(vLit, 0.0) + 0.28 * min(vLit, 0.0), 0.0, 1.0);
    lamp = max(lamp, mix(share, step(1.0 - share, someone), sharp) * windows);
    paint = mix(paint, uGlass + 0.12 * (1.0 - uNight) * smoothstep(0.0, 30.0, vLocal.y), windows * 0.85);
    if (vInfo.z > 0.5) paint *= 0.9 + 0.1 * step(0.5, fract((across + vLocal.y) * 1.6)); // diagonal stripes: an estimate
  } else if (!wall && vLocal.y > vSize.y * 0.3) {
    // A lighter edge around flat roofs makes blocks read as buildings.
    vec2 edge = vSize.xz * 0.5 - abs(vLocal.xz);
    if (facing.y > 0.95) paint = mix(paint, uPlaster, 0.55 * (1.0 - smoothstep(0.09, 0.13, min(edge.x, edge.y))));
  }

  // Darker near the ground, like real streets.
  paint *= mix(0.74, 1.0, smoothstep(0.0, 1.6, vLocal.y));
  float chosen = max(vLit, 0.0);
  float hidden = max(-vLit, 0.0);
  paint = mix(paint, vec3(dot(paint, vec3(0.3, 0.6, 0.1))) * mix(1.0, 0.55, uNight), hidden * 0.75);
  paint = mix(paint, uLamp, chosen * (wall ? 0.18 : 0.55));
  diffuseColor.rgb = paint;`;

const FRAGMENT_LIGHT = /* glsl */ `
  totalEmissiveRadiance += uLamp * lamp * (uNight * mix(1.15, 2.2, chosen) + (1.0 - uNight) * chosen * 0.7);
  totalEmissiveRadiance += uLamp * chosen * mix(0.06, 0.2, uNight) * (wall ? 1.0 : 2.0);`;

export interface Buildings {
  group: Object3D;
  /** 1 = lit up, 0 = normal, -1 = dimmed. Changes fade in over a moment. */
  setLight: (index: number, light: number) => void;
  /** Returns true while something is still changing. */
  update: (seconds: number) => boolean;
  dispose: () => void;
}

export function createBuildings(plan: CityPlan, uniforms: SharedUniforms): Buildings {
  const group = new Object3D();
  const material = new MeshLambertMaterial({ flatShading: true });
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  const patch = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`).replace("#include <begin_vertex>", VERTEX_BODY);
  };
  material.onBeforeCompile = (shader) => {
    patch(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", FRAGMENT_COLOR)
      .replace("#include <emissivemap_fragment>", FRAGMENT_LIGHT);
  };
  depth.onBeforeCompile = patch;

  // Where each building ended up, so its light can be changed later.
  const slots: { light: InstancedBufferAttribute; at: number }[] = new Array(plan.buildings.length);
  const target = new Float32Array(plan.buildings.length);
  const current = new Float32Array(plan.buildings.length);
  const shapes: BufferGeometry[] = [];

  const add = (shape: BufferGeometry, members: Building[]) => {
    shapes.push(shape);
    if (!members.length) return;
    const geometry = instanced(shape);
    const size = new Float32Array(members.length * 3);
    const color = new Float32Array(members.length * 3);
    const info = new Float32Array(members.length * 4);
    const light = new InstancedBufferAttribute(new Float32Array(members.length), 1);
    const mesh = new InstancedMesh(geometry, material, members.length);
    const matrix = new Matrix4();
    const paint = new Color();
    members.forEach((b, i) => {
      size.set([b.w, b.h, b.d], i * 3);
      paint.set(colorOf(b.file.language)).toArray(color, i * 3);
      const kind = { office: 0, house: 1, workshop: 2, kiosk: 3 }[b.kind];
      info.set([b.rows, (b.index * 0.6180339) % 1, b.file.parsedBy === "regex" ? 1 : 0, kind], i * 4);
      mesh.setMatrixAt(i, matrix.makeTranslation(b.x, PAVEMENT_TOP, b.z));
      slots[b.index] = { light, at: i };
    });
    geometry.setAttribute("aSize", new InstancedBufferAttribute(size, 3));
    geometry.setAttribute("aColor", new InstancedBufferAttribute(color, 3));
    geometry.setAttribute("aInfo", new InstancedBufferAttribute(info, 4));
    geometry.setAttribute("aLit", light);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false; // three can't know the shader moves the corners
    mesh.raycast = () => {}; // clicks are handled in picking.ts, which is much faster
    group.add(mesh);
  };
  const of = (test: (b: Building) => boolean) => plan.buildings.filter(test);
  // Every folder has its own architect, so you can tell districts apart by their roofs.
  const styles = plan.districts.map((d) => styleOf(d.district.path));
  OFFICE_SHAPES.forEach((shape, s) => add(shape(), of((b) => b.kind === "office" && b.h < TOWER_FROM && styles[b.district] === s)));
  TOWER_SHAPES.forEach((shape, s) => add(shape(), of((b) => b.kind === "office" && b.h >= TOWER_FROM && styles[b.district] === s)));
  add(houseShape(), of((b) => b.kind === "house"));
  add(workshopShape(), of((b) => b.kind === "workshop"));
  add(kioskShape(), of((b) => b.kind === "kiosk"));

  let changing = false;
  return {
    group,
    setLight: (index, light) => {
      if (target[index] !== light) changing = true;
      target[index] = light;
    },
    update: (seconds) => {
      if (!changing) return false;
      changing = false;
      const step = 1 - Math.exp(-seconds * 7);
      for (let i = 0; i < target.length; i++) {
        if (current[i] === target[i]) continue;
        current[i] += (target[i] - current[i]) * step;
        if (Math.abs(target[i] - current[i]) < 0.01) current[i] = target[i];
        else changing = true;
        slots[i].light.setX(slots[i].at, current[i]);
        slots[i].light.needsUpdate = true;
      }
      return true;
    },
    dispose: () => {
      for (const mesh of group.children) if (mesh instanceof InstancedMesh) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const shape of shapes) shape.dispose();
      material.dispose();
      depth.dispose();
    },
  };
}

/** Picks a building style from a folder's name, always the same one for the same name. */
function styleOf(path: string): number {
  let sum = 7;
  for (const letter of path) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return sum % OFFICE_SHAPES.length;
}

/** How far the pavement sticks out above the street. Buildings stand on it. */
export const PAVEMENT_TOP = 0.16;
