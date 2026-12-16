// Draws every building with one draw call per shape. Windows, lights and roof edges are painted by a
// small shader, so a tower with 300 windows costs as much as a plain box.
import { Color, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshDepthMaterial, MeshLambertMaterial, Object3D, RGBADepthPacking, type BufferGeometry, type IUniform, type WebGLProgramParametersWithUniforms } from "three";
import { colorOf } from "../../lib/city/colors.ts";
import { PAVEMENT_TOP, type Building, type CityPlan } from "../../lib/city/layout.ts";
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
  varying vec3 vLocal; varying vec3 vSize; varying vec3 vPaint; varying vec4 vInfo; varying float vLit; varying vec3 vRay;
  ${GROW}`;

const VERTEX_BODY = /* glsl */ `
  vLocal = position * aSize + fixedPart;
  vSize = aSize; vPaint = aColor; vInfo = aInfo; vLit = aLit;
  vec3 transformed = vLocal;
  // While an answer is open, buildings that aren't part of it sink into the ground. Same sum as sunkHeight().
  float sunk = smoothstep(0.5, 1.0, -aLit);
  transformed.y -= sunk * (aSize.y - min(aSize.y, 1.0 + aSize.y * 0.12));
  // Below -1 a building makes way for an open one: all the way down, with its roof and its mast.
  transformed.y -= smoothstep(0.0, 1.0, -aLit - 1.0) * (aSize.y + 2.0);
  transformed.y *= growth(instanceMatrix[3].xz);
  vRay = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz - cameraPosition; // from the eye to here`;

const FRAGMENT_HEAD = /* glsl */ `
  uniform float uNight; uniform float uTime; uniform vec3 uPlaster; uniform vec3 uGlass; uniform vec3 uLamp;
  varying vec3 vLocal; varying vec3 vSize; varying vec3 vPaint; varying vec4 vInfo; varying float vLit; varying vec3 vRay;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float within(vec2 p, vec2 low, vec2 high) { vec2 a = step(low, p) * step(p, high); return a.x * a.y; }

  // The room behind a window. There's no real room: we follow the line of sight through the glass and
  // work out which wall, floor or piece of furniture it would hit. Sizes are in city units.
  vec3 roomBehind(vec2 from, vec2 size, vec3 into, float who) {
    vec3 room = vec3(size, 0.6);
    into = mix(into, vec3(0.0001), lessThan(abs(into), vec3(0.0001)));
    vec3 reach = (step(0.0, into) * room - vec3(from, 0.0)) / into;
    float far = min(reach.x, min(reach.y, reach.z));
    vec3 at = vec3(from, 0.0) + into * far;
    float a = fract(who * 7.3), b = fract(who * 23.7), c = fract(who * 61.1);
    vec3 walls = a < 0.35 ? vec3(0.72, 0.6, 0.42) : a < 0.65 ? vec3(0.42, 0.55, 0.55) : a < 0.85 ? vec3(0.7, 0.68, 0.62) : vec3(0.58, 0.3, 0.24);
    vec3 color = walls;
    if (far == reach.y) color = into.y > 0.0 ? vec3(0.85, 0.82, 0.74) : vec3(0.34, 0.2, 0.11);
    else if (far == reach.x) color = walls * 0.72;
    else {
      // On the back wall: a picture, or a bookcase.
      if (b < 0.5) color = mix(color, mix(vec3(0.8, 0.3, 0.12), vec3(0.1, 0.25, 0.5), c), within(at.xy, vec2(size.x * 0.28, 0.24), vec2(size.x * 0.28 + 0.14, 0.35)));
      else {
        float shelf = within(at.xy, vec2(size.x * 0.5, 0.0), vec2(size.x * 0.95, 0.34));
        vec3 books = mix(vec3(0.5, 0.12, 0.12), vec3(0.1, 0.3, 0.42), hash(vec3(floor(at.x * 45.0), floor(at.y * 11.0), who)));
        color = mix(color, fract(at.y * 11.0) < 0.16 ? vec3(0.22, 0.13, 0.07) : books, shelf);
      }
      color *= 0.9;
    }
    // Halfway into the room: a table, and often someone at it.
    float halfway = 0.26 / into.z;
    if (halfway < far) {
      vec2 p = from + into.xy * halfway;
      float middle = size.x * (0.35 + 0.3 * b);
      if (c > 0.4) {
        vec3 shirt = b < 0.3 ? vec3(0.7, 0.16, 0.06) : b < 0.55 ? vec3(0.06, 0.2, 0.55) : b < 0.8 ? vec3(0.75, 0.55, 0.08) : vec3(0.1, 0.4, 0.2);
        color = mix(color, shirt, within(p, vec2(middle - 0.05, 0.08), vec2(middle + 0.05, 0.215)));
        color = mix(color, vec3(0.72, 0.44, 0.28), 1.0 - step(0.034, length(p - vec2(middle, 0.25))));
        color = mix(color, vec3(0.06, 0.04, 0.03), (1.0 - step(0.037, length(p - vec2(middle, 0.262)))) * step(0.262, p.y));
      }
      color = mix(color, vec3(0.45, 0.28, 0.14), within(p, vec2(middle - 0.13, 0.105), vec2(middle + 0.13, 0.13)));
    }
    return color * mix(1.0, 0.72, at.z / room.z); // darker towards the back
  }`;

// vInfo: x = rows of windows, y = a random number, z = 1 for estimated files, w = kind (0 office, 1 house, 2 workshop, 3 kiosk)
const FRAGMENT_COLOR = /* glsl */ `
  vec3 facing = normalize(cross(dFdx(vLocal), dFdy(vLocal)));
  bool wall = abs(facing.y) < 0.35;
  bool facesX = abs(facing.x) > abs(facing.z);
  float across = facesX ? vLocal.z : vLocal.x;
  float width = facesX ? vSize.z : vSize.x;
  float windows = 0.0; float lamp = 0.0; float indoors = 1.0;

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
    // 1 when a window is big enough on the screen to look through it, 0 when it's only a few pixels.
    float near = vInfo.w < 1.5 ? 1.0 - smoothstep(0.024, 0.05, max(fwidth(grid.x), fwidth(grid.y))) : 0.0;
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
    vec3 pane = uGlass + 0.12 * (1.0 - uNight) * smoothstep(0.0, 30.0, vLocal.y);
    if (near > 0.0) {
      vec2 cellSize = vec2(width / columns, rowHeight);
      vec2 at = cell * cellSize;
      vec4 hole = frame * cellSize.xxyy; // left, right, bottom, top, in city units
      bool house = vInfo.w > 0.5;
      float pixel = max(fwidth(across), fwidth(vLocal.y));
      float edge = max(0.008, pixel * 0.6);

      vec3 ray = normalize(vRay);
      vec3 into = vec3(facesX ? ray.z : ray.x, ray.y, max(0.02, -dot(ray, facing)));
      float who = hash(vec3(floor(grid) + 3.0, vInfo.y * 37.0 + (facesX ? 2.0 : 5.0)));
      vec3 room = roomBehind(at - vec2(0.0, max(0.0, hole.z - 0.1)), vec2(cellSize.x, hole.w - max(0.0, hole.z - 0.1) + 0.07), into, who);
      // Some people like their curtains closed.
      if (who < 0.16) room = vec3(0.7, 0.62, 0.5) * (0.82 + 0.18 * sin(at.x * 190.0));
      indoors = clamp(dot(room, vec3(0.3, 0.6, 0.1)) * 1.9, 0.12, 1.25);
      // By day the glass also mirrors the sky, most when you look along the wall.
      float mirror = mix(0.2, 0.75, pow(1.0 - into.z, 3.0));
      pane = mix(pane, mix(room * mix(0.42, 0.3, uNight), pane * 1.25, mirror), near);

      // A frame with a bar in the middle, a sill under it, and a ledge between the floors.
      float border = min(min(at.x - hole.x, hole.y - at.x), min(at.y - hole.z, hole.w - at.y));
      float bar = max(1.0 - smoothstep(0.02, 0.02 + edge, border), 1.0 - smoothstep(0.008, 0.008 + edge, abs(at.x - cellSize.x * 0.5)));
      vec3 trim = uPlaster * 1.05;
      float sill = within(at, vec2(hole.x - 0.03, hole.z - 0.035), vec2(hole.y + 0.03, hole.z));
      float under = within(at, vec2(hole.x - 0.02, hole.z - 0.065), vec2(hole.y + 0.03, hole.z - 0.035));
      paint = mix(paint, paint * 0.72, under * near * step(0.5, vInfo.x + float(house)));
      paint = mix(paint, trim, sill * near);
      if (house) {
        // Wooden shutters, in a darker shade of the roof.
        float shutter = within(at, vec2(hole.x - 0.085, hole.z - 0.01), vec2(hole.x - 0.01, hole.w + 0.01)) + within(at, vec2(hole.y + 0.01, hole.z - 0.01), vec2(hole.y + 0.085, hole.w + 0.01));
        paint = mix(paint, roofColor * (0.62 + 0.1 * step(0.5, fract(at.y * 26.0))), shutter * near);
      } else {
        float ledge = 1.0 - smoothstep(0.03, 0.03 + edge, at.y);
        float shade = smoothstep(rowHeight - 0.05 - edge, rowHeight - 0.05, at.y);
        paint = mix(paint, trim, ledge * near * 0.75);
        paint *= 1.0 - 0.16 * shade * near;
      }
      pane = mix(pane, trim, bar * near);
      lamp *= 1.0 - 0.85 * bar * near;

      // The front door, in the middle of every side. An awning over it, or a step in front of a house.
      vec2 door = vec2(abs(across), vLocal.y);
      float tall = house ? 0.4 : 0.44;
      if (door.x < 0.34 && door.y < tall + 0.16 && vSize.y > 0.9) {
        float around = step(door.x, 0.17) * step(door.y, tall + 0.03);
        float opening = step(door.x, 0.14) * step(door.y, tall);
        vec3 leaf = house ? roofColor * 0.5 : mix(uGlass, vec3(0.5, 0.42, 0.28), 0.35 + 0.4 * uNight);
        if (!house && door.x < 0.012) leaf = trim;
        if (house && length(vec2(across - 0.09, vLocal.y - 0.2)) < 0.016) leaf = uLamp;
        windows *= 1.0 - near * step(door.x, 0.3) * step(door.y, tall + 0.14);
        lamp *= 1.0 - near * step(door.x, 0.3) * step(door.y, tall + 0.14);
        paint = mix(paint, trim, around * near);
        paint = mix(paint, leaf, opening * near);
        float awning = step(door.x, 0.27) * step(tall + 0.03, door.y) * step(door.y, tall + 0.12);
        paint = mix(paint, mod(floor((across + 0.27) / 0.09), 2.0) < 0.5 ? roofColor : uPlaster, awning * near * (house ? 0.0 : 1.0));
        if (!house) lamp = max(lamp, opening * near * 0.35);
      }
    }
    paint = mix(paint, pane, windows * mix(0.85, 1.0, near));
    lamp *= mix(1.0, indoors * 0.95, near);
    if (vInfo.z > 0.5) paint *= 0.9 + 0.1 * step(0.5, fract((across + vLocal.y) * 1.6)); // diagonal stripes: an estimate
  } else if (!wall && vLocal.y > vSize.y * 0.3) {
    // A lighter edge around flat roofs makes blocks read as buildings.
    vec2 edge = vSize.xz * 0.5 - abs(vLocal.xz);
    if (facing.y > 0.95) paint = mix(paint, uPlaster, 0.55 * (1.0 - smoothstep(0.09, 0.13, min(edge.x, edge.y))));
    else {
      // Roof tiles on sloping roofs, up close.
      float rows = vLocal.y * 11.0, wide = vLocal.z * 7.0 + 0.5 * floor(rows);
      float size = max(fwidth(vLocal.y) * 11.0, fwidth(vLocal.z) * 7.0);
      float gap = max(1.0 - smoothstep(0.1, 0.2, fract(rows)), 1.0 - smoothstep(0.05, 0.1, fract(wide)));
      paint *= 1.0 - 0.2 * gap * (1.0 - smoothstep(0.12, 0.35, size));
    }
  }

  // Darker near the ground, like real streets.
  paint *= mix(0.74, 1.0, smoothstep(0.0, 1.6, vLocal.y));
  float chosen = max(vLit, 0.0);
  float hidden = clamp(-vLit, 0.0, 1.0);
  paint = mix(paint, vec3(dot(paint, vec3(0.3, 0.6, 0.1))) * mix(1.0, 0.55, uNight), hidden * 0.75);
  paint = mix(paint, uLamp, chosen * (wall ? 0.18 : 0.55));
  diffuseColor.rgb = paint;`;

const FRAGMENT_LIGHT = /* glsl */ `
  totalEmissiveRadiance += uLamp * lamp * (uNight * mix(1.15, 2.2, chosen) + (1.0 - uNight) * chosen * 0.7);
  totalEmissiveRadiance += uLamp * chosen * mix(0.06, 0.2, uNight) * (wall ? 1.0 : 2.0);`;

export interface Buildings {
  group: Object3D;
  /** 1 = lit up, 0 = normal, -1 = dimmed and sunk, -2 = gone. Changes fade in over a moment. */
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
