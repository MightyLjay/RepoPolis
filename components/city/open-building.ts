// The building you opened: no outer walls, so you can look inside every floor. Only one exists at a
// time. It's made of plain boxes in a single draw call, so even 20 furnished floors cost very little.
import { BoxGeometry, Color, InstancedBufferAttribute, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D } from "three";
import type { OpenPlace } from "../../lib/city/floors.ts";
import { PAVEMENT_TOP } from "../../lib/city/layout.ts";
import { randomFrom } from "../../lib/city/scenery.ts";
import type { SharedUniforms } from "./buildings.ts";
import { instanced, unitBox } from "./geometry.ts";
import { createPatches } from "./glow.ts";

export interface OpenBuilding {
  group: Object3D;
  /** The floor under the mouse glows. null for none. */
  setHover: (floor: number | null) => void;
  /** Lets the building rise. Returns true while it's still moving. */
  update: (seconds: number, atOnce: boolean) => boolean;
  dispose: () => void;
}

const SLAB = 0.14;
/** Walls have no colour of their own: the shader gives them the city's plaster, which changes at night. */
const PLASTER = "plaster";

/** Every floor is furnished a little differently, so you can tell them apart. */
const GROUNDS = ["#cfae82", "#b4c1bf", "#dccba8", "#a7b5c2", "#c7b299"];
const BOOKS = ["#b8456f", "#3178c6", "#e8c547", "#57a773", "#d9663d"];
const SHIRTS = ["#d9663d", "#3178c6", "#e8c547", "#57a773", "#a86fd1", "#f7f6ef"];
const HAIR = ["#2e2521", "#5a3b24", "#8a8f98", "#1d1d22"];

export function createOpenBuilding(open: OpenPlace, uniforms: SharedUniforms): OpenBuilding {
  const at: number[] = [], size: number[] = [], color: number[] = [], look: number[] = [];
  const paint = new Color();

  /** `x`, `z`: the middle. `y`: the underside. `glow`: 0 = outside, 1 = lit by the room, 2 = a lamp or screen. */
  const box = (floor: number, x: number, y: number, z: number, w: number, h: number, d: number, fill: string, glow = 0) => {
    at.push(open.x + x, y, open.z + z);
    size.push(w, h, d);
    if (fill === PLASTER) color.push(-1, 0, 0);
    else color.push(...paint.set(fill).toArray());
    look.push(floor, glow);
  };

  const { w, d, base } = open;
  const coreW = w * 0.3, coreD = d * 0.3;

  // --- The closed base, with an entrance on every side ---
  box(-1, 0, 0, 0, w + 0.5, 0.1, d + 0.5, PLASTER);
  box(-1, 0, 0.1, 0, w, base - 0.1, d, PLASTER);
  if (base > 1) {
    for (const [x, z, alongX] of [[0, d / 2, true], [0, -d / 2, true], [w / 2, 0, false], [-w / 2, 0, false]] as const) {
      const side = Math.sign(x + z);
      box(-1, x, 0.1, z, alongX ? 0.9 : 0.06, 0.78, alongX ? 0.06 : 0.9, "#3f5d6b", 1);
      box(-1, x + (alongX ? 0 : side * 0.22), 0.94, z + (alongX ? side * 0.22 : 0), alongX ? 1.3 : 0.5, 0.07, alongX ? 0.5 : 1.3, "#00664b");
    }
    for (let y = 1.5; y < base - 0.3; y += 0.9) box(-1, 0, y, 0, w + 0.08, 0.07, d + 0.08, PLASTER);
  }

  open.floors.forEach((floor, i) => {
    const { y, h } = floor;
    const random = randomFrom(i * 7919 + open.index * 31 + 5);
    // The plate, with an edge in the colour of the file's language.
    box(i, 0, y, 0, w + 0.1, SLAB, d + 0.1, PLASTER);
    box(i, 0, y + 0.015, 0, w + 0.2, SLAB - 0.03, d + 0.2, floor.color);
    const ground = y + SLAB;

    if (floor.opens.kind === "rest") {
      // Everything that didn't fit: a floor with its shutters down.
      box(i, 0, ground, 0, w - 0.1, h - SLAB, d - 0.1, "#8b979c");
      for (let line = ground + 0.2; line < y + h - 0.1; line += 0.2) box(i, 0, line, 0, w - 0.06, 0.03, d - 0.06, "#6f7b81");
      return;
    }

    box(i, 0, ground, 0, w - 0.06, 0.02, d - 0.06, GROUNDS[Math.floor(random() * GROUNDS.length)], 1);
    box(i, 0, ground, 0, coreW, h - SLAB, coreD, PLASTER, 1);
    for (const side of [-1, 1]) {
      box(i, 0, ground + 0.02, side * (coreD / 2 + 0.012), 0.46, Math.min(0.82, h - 0.4), 0.02, "#7d888c", 1); // lift doors
      for (const end of [-1, 1]) box(i, side * (w / 2 - 0.09), ground, end * (d / 2 - 0.09), 0.14, h - SLAB, 0.14, PLASTER);
    }
    // Thin window posts, so it reads as a glass front without hiding what's behind it.
    const post = (x: number, z: number) => box(i, x, ground, z, 0.035, h - SLAB, 0.035, "#5b6b73");
    for (let n = 1, count = Math.round(w / 1.3); n < count; n++) for (const z of [-1, 1]) post((n / count - 0.5) * w, z * (d / 2 - 0.04));
    for (let n = 1, count = Math.round(d / 1.3); n < count; n++) for (const x of [-1, 1]) post(x * (w / 2 - 0.04), (n / count - 0.5) * d);
    // Ceiling lamps.
    for (const side of [-1, 1]) {
      box(i, 0, y + h - 0.05, side * (d / 2 + coreD / 2) * 0.52, w * 0.72, 0.04, 0.1, "#ffe3ae", 2);
      box(i, side * (w / 2 + coreW / 2) * 0.52, y + h - 0.05, 0, 0.1, 0.04, d * 0.4, "#ffe3ae", 2);
    }

    // Bookshelves against the lift.
    const shelf = Math.min(0.8, h - 0.45);
    for (const side of [-1, 1]) {
      const sx = side * (coreW / 2 + 0.08);
      box(i, sx, ground + 0.02, 0, 0.14, shelf, coreD * 0.8, "#8a6b4d", 1);
      for (let row = 0; row < 3; row++) {
        for (let n = 0; n < 4; n++) {
          box(i, sx + side * 0.03, ground + 0.08 + (row * shelf) / 3, (n / 4 - 0.375) * coreD * 0.72, 0.12, (shelf / 3) * (0.5 + random() * 0.25), coreD * 0.14, BOOKS[Math.floor(random() * BOOKS.length)], 1);
        }
      }
    }
    // A place to sit, on a rug in the file's colour, in the corners without a plant.
    for (const side of [-1, 1]) {
      const lx = side * (w / 2 - 0.62), lz = side * (d / 2 - 0.6);
      box(i, lx, ground + 0.02, lz, 1.0, 0.012, 0.9, floor.color, 1);
      box(i, lx, ground + 0.03, lz + side * 0.28, 0.74, 0.17, 0.26, "#eee7da", 1);
      box(i, lx, ground + 0.2, lz + side * 0.38, 0.74, 0.16, 0.08, "#eee7da", 1);
      box(i, lx, ground + 0.03, lz - side * 0.14, 0.34, 0.13, 0.22, "#8a6b4d", 1);
    }

    // An image or a font: pictures on stands, and a visitor.
    if (!floor.desks) {
      for (const side of [-1, 1]) {
        for (const x of [-0.26, 0.02]) {
          const px = -side * x * w, pz = side * (d / 2 - 0.42);
          box(i, px, ground + 0.02, pz, 0.05, 0.3, 0.05, "#5b6b73", 1);
          box(i, px, ground + 0.28, pz, 0.62, 0.46, 0.05, "#f7f6ef", 1);
          box(i, px, ground + 0.33, pz + side * 0.03, 0.5, 0.36, 0.02, BOOKS[Math.floor(random() * BOOKS.length)], 1);
        }
        person(i, side * w * 0.12, ground + 0.02, side * (d / 2 - 0.95), random);
      }
    }

    // Desks stand around the lift, each with someone at work. Fuller files get fuller floors.
    const places: [number, number, number][] = []; // x, z, and which way the person looks
    const nearZ = d / 2 - 0.52, nearX = w / 2 - 0.5;
    for (const x of [-0.24, 0.04, -0.4]) places.push([x * w, nearZ, 0], [-x * w, -nearZ, 2]);
    places.push([nearX, -0.06 * d, 1], [-nearX, 0.06 * d, 3]);
    places.slice(0, floor.desks).forEach(([x, z, turn]) => desk(i, x, ground + 0.02, z, turn, random));
    // A plant in two of the corners.
    for (const side of [-1, 1]) {
      const px = side * (w / 2 - 0.34), pz = -side * (d / 2 - 0.34);
      box(i, px, ground + 0.02, pz, 0.16, 0.14, 0.16, "#f7f6ef", 1);
      box(i, px, ground + 0.16, pz, 0.26, 0.2 + random() * 0.18, 0.26, "#5f9560", 1);
    }
  });

  /** A table, a screen, and a person on a chair. `turn` counts quarter turns. */
  function desk(floor: number, x: number, y: number, z: number, turn: number, random: () => number) {
    const put = (dx: number, dy: number, dz: number, bw: number, bh: number, bd: number, fill: string, glow = 1) => {
      const [tx, tz] = [[dx, dz], [dz, -dx], [-dx, -dz], [-dz, dx]][turn];
      box(floor, x + tx, y + dy, z + tz, turn % 2 ? bd : bw, bh, turn % 2 ? bw : bd, fill, glow);
    };
    const shirt = SHIRTS[Math.floor(random() * SHIRTS.length)];
    put(0, 0.3, 0, 0.66, 0.04, 0.32, "#f0e6d6");
    put(-0.28, 0, 0, 0.04, 0.3, 0.28, "#b9a489");
    put(0.28, 0, 0, 0.04, 0.3, 0.28, "#b9a489");
    put(0.02, 0.36, 0.06, 0.28, 0.18, 0.02, "#22333b");
    put(0.02, 0.375, 0.047, 0.25, 0.15, 0.01, "#9fd8ff", 2); // the side of the screen that faces the person
    put(0.02, 0.18, -0.3, 0.2, 0.05, 0.2, "#3c474d");
    put(0.02, 0.23, -0.3, 0.17, 0.22, 0.13, shirt);
    put(0.02, 0.46, -0.3, 0.11, 0.12, 0.11, "#e2b48f");
    put(0.02, 0.56, -0.31, 0.125, 0.04, 0.125, HAIR[Math.floor(random() * HAIR.length)]);
  }

  /** Someone standing up. */
  function person(floor: number, x: number, y: number, z: number, random: () => number) {
    box(floor, x, y, z, 0.14, 0.3, 0.1, "#34495a", 1);
    box(floor, x, y + 0.3, z, 0.18, 0.24, 0.12, SHIRTS[Math.floor(random() * SHIRTS.length)], 1);
    box(floor, x, y + 0.55, z, 0.11, 0.13, 0.11, "#e2b48f", 1);
    box(floor, x, y + 0.66, z, 0.125, 0.04, 0.125, HAIR[Math.floor(random() * HAIR.length)], 1);
  }

  // --- The roof: a low wall, a garden, and the machine room over the lift ---
  const top = open.h;
  box(-2, 0, top, 0, w + 0.16, SLAB, d + 0.16, PLASTER);
  const roof = top + SLAB;
  for (const side of [-1, 1]) {
    box(-2, 0, roof, side * (d / 2), w + 0.16, 0.2, 0.1, PLASTER);
    box(-2, side * (w / 2), roof, 0, 0.1, 0.2, d + 0.16, PLASTER);
    box(-2, side * w * 0.33, roof, 0, w * 0.16, 0.1, d * 0.62, "#7aa65a");
    for (const z of [-0.2, 0, 0.2]) box(-2, side * w * 0.33, roof + 0.1, z * d, 0.28, 0.26, 0.28, "#5f9560");
  }
  box(-2, 0, roof, 0, coreW, 0.6, coreD, PLASTER);

  const geometry = instanced(unitBox());
  geometry.setAttribute("aAt", new InstancedBufferAttribute(new Float32Array(at), 3));
  geometry.setAttribute("aSize", new InstancedBufferAttribute(new Float32Array(size), 3));
  geometry.setAttribute("aColor", new InstancedBufferAttribute(new Float32Array(color), 3));
  geometry.setAttribute("aLook", new InstancedBufferAttribute(new Float32Array(look), 2));
  geometry.instanceCount = look.length / 2;

  const own = { uOpen: { value: 0 }, uHover: { value: -9 } };
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 aAt; attribute vec3 aSize; attribute vec3 aColor; attribute vec2 aLook;
        uniform float uOpen; uniform float uFar; varying vec3 vPaint; varying vec2 vLook;`)
      // It unfolds from the ground like an accordion, and folds up again when you zoom far out.
      .replace("#include <begin_vertex>", `
        vPaint = aColor; vLook = aLook;
        vec3 transformed = position * aSize + aAt;
        transformed.y = transformed.y * uOpen * (1.0 - uFar) + ${PAVEMENT_TOP};`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uNight; uniform float uHover; uniform vec3 uPlaster; uniform vec3 uLamp; varying vec3 vPaint; varying vec2 vLook;`)
      .replace("#include <color_fragment>", `
        bool here = abs(vLook.x - uHover) < 0.5;
        diffuseColor.rgb = vPaint.r < 0.0 ? uPlaster : vPaint;
        if (here && vLook.y < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, uLamp, 0.75);`)
      // The ceiling keeps the sun out, so the rooms bring their own light. It matters most at night.
      .replace("#include <emissivemap_fragment>", `
        if (vLook.y > 1.5) totalEmissiveRadiance += diffuseColor.rgb * mix(0.5, 1.5, uNight);
        else if (vLook.y > 0.5) totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(0.3), vec3(1.0, 0.8, 0.5) * 0.85, uNight) * (here ? 1.5 : 1.0);
        else if (here) totalEmissiveRadiance += uLamp * 0.35;`);
  };

  const group = new Object3D();
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  // The sun shines between open floors, which gives a street full of stripes. An invisible solid
  // block throws the shadow instead.
  const block = new BoxGeometry(w, 1, d).translate(0, 0.5, 0);
  const invisible = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const shade = new Mesh(block, invisible);
  shade.position.set(open.x, PAVEMENT_TOP, open.z);
  shade.castShadow = true;
  shade.scale.y = 0.001;
  group.add(mesh, shade);
  // Where it meets the pavement, and the light that falls out of it at night.
  const spot = { x: open.x, z: open.z, w: w + 0.5, d: d + 0.5 };
  const contact = createPatches([{ ...spot, reach: 0.6 }], uniforms, { color: "#0a2230", strength: "0.5", light: false });
  const shine = createPatches([{ ...spot, reach: 5 }], uniforms, { color: "#ffb85a", strength: "uNight * 0.5", light: true, height: PAVEMENT_TOP + 0.02 });
  group.add(contact.mesh, shine.mesh);
  for (const part of [mesh, shade]) part.raycast = () => {}; // clicks are handled in picking.ts

  let opened = 0;
  return {
    group,
    setHover: (floor) => { own.uHover.value = floor ?? -9; },
    update: (seconds, atOnce) => {
      if (opened >= 1) return false;
      opened = atOnce ? 1 : Math.min(1, opened + seconds / 0.75);
      own.uOpen.value = 1 - (1 - opened) ** 3;
      shade.scale.y = open.h * own.uOpen.value;
      return true;
    },
    dispose: () => { for (const part of [geometry, material, block, invisible, contact, shine]) part.dispose(); },
  };
}
