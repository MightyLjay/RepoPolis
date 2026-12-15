// Cars. Each one drives around its own block, always in the same direction. Neighbouring blocks
// share a street, so the result is two-way traffic without any car knowing about another.
import { AdditiveBlending, BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, PlaneGeometry, type WebGLProgramParametersWithUniforms } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CityPlan } from "../../lib/city/layout.ts";
import { randomFrom } from "../../lib/city/scenery.ts";
import type { SharedUniforms } from "./buildings.ts";

const COLORS = ["#f4f4f0", "#d94f3d", "#2f6f9f", "#f0c244", "#3a4750", "#8fb7a5"];
const LANE = 0.5;

export function createTraffic(plan: CityPlan, uniforms: SharedUniforms): { group: Object3D; dispose: () => void } {
  const random = randomFrom(7);
  // Streets around the parts of the project that are used most are the busiest.
  const cars: { district: number; start: number; speed: number; color: string }[] = [];
  for (const plot of plan.districts) {
    const length = 2 * (plot.cell.w + plot.cell.d);
    const users = plot.buildings.reduce((n, i) => n + plan.buildings[i].file.importedBy, 0);
    const wanted = Math.min(Math.round(length / 14 + Math.sqrt(users) * 0.9), Math.floor(length / 2.2));
    for (let i = 0; i < wanted; i++) cars.push({ district: plot.index, start: (i + random() * 0.6) / wanted, speed: 1.5 + random() * 0.5, color: COLORS[Math.floor(random() * COLORS.length)] });
  }
  cars.splice(700);

  const body = new BoxGeometry(0.62, 0.15, 0.3).translate(0, 0.125, 0), cabin = new BoxGeometry(0.34, 0.12, 0.25).translate(-0.04, 0.26, 0);
  const carShape = mergeGeometries([body, cabin]);
  body.dispose();
  cabin.dispose();
  // The light in front of each car, lying on the road. It follows exactly the same route.
  const beamShape = new PlaneGeometry(1.5, 0.62).rotateX(-Math.PI / 2).translate(1.05, 0.05, 0);

  const drive = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute vec4 aLoop; attribute vec3 aDrive; attribute vec3 aPaint;
        uniform float uTime; uniform float uFar; uniform float uGrow;
        varying vec3 vPaint; varying vec3 vPart;`)
      .replace("#include <begin_vertex>", /* glsl */ `
        // aLoop: corner x, corner z, width and depth of the block. aDrive: start, speed.
        float total = 2.0 * (aLoop.z + aLoop.w);
        float at = mod(aDrive.x * total + uTime * aDrive.y, total);
        vec2 place; vec2 heading;
        if (at < aLoop.z) { place = vec2(at, 0.0); heading = vec2(1.0, 0.0); }
        else if (at < aLoop.z + aLoop.w) { place = vec2(aLoop.z, at - aLoop.z); heading = vec2(0.0, 1.0); }
        else if (at < 2.0 * aLoop.z + aLoop.w) { place = vec2(2.0 * aLoop.z + aLoop.w - at, aLoop.w); heading = vec2(-1.0, 0.0); }
        else { place = vec2(0.0, total - at); heading = vec2(0.0, -1.0); }
        place += aLoop.xy;
        vec2 side = vec2(-heading.y, heading.x);
        vec2 ground = place + heading * position.x + side * position.z;
        float shown = smoothstep(0.75, 1.0, uGrow) * (1.0 - uFar);
        vec3 transformed = vec3(ground.x, position.y * shown - (1.0 - shown) * 0.5, ground.y);
        vPaint = aPaint; vPart = position;`);
  };
  const material = new MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    drive(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNight; varying vec3 vPaint; varying vec3 vPart;")
      .replace("#include <color_fragment>", /* glsl */ `
        bool glass = vPart.y > 0.205 && vPart.y < 0.3;
        vec3 car = (glass ? vec3(0.13, 0.2, 0.26) : vPaint * (vPart.y > 0.19 ? 1.0 : 0.74)) * mix(1.0, 0.3, uNight);
        if (vPart.x > 0.3) car = mix(car, vec3(1.0, 0.92, 0.7), uNight);
        if (vPart.x < -0.3) car = mix(car, vec3(0.95, 0.1, 0.06), uNight);
        diffuseColor.rgb = car;`);
  };
  const beam = new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  beam.onBeforeCompile = (shader) => {
    drive(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNight; uniform float uFocus; varying vec3 vPaint; varying vec3 vPart;")
      .replace("#include <color_fragment>", /* glsl */ `
        float ahead = clamp((vPart.x - 0.3) / 1.5, 0.0, 1.0);
        float spread = 1.0 - smoothstep(0.1, 0.14 + 0.18 * ahead, abs(vPart.z));
        diffuseColor = vec4(1.0, 0.86, 0.58, spread * (1.0 - ahead) * (1.0 - ahead) * 0.6 * uNight * (1.0 - 0.6 * uFocus));`);
  };

  const n = cars.length;
  const loop = new Float32Array(n * 4), start = new Float32Array(n * 3), paint = new Float32Array(n * 3);
  const color = new Color();
  cars.forEach((car, i) => {
    const { cell } = plan.districts[car.district];
    loop.set([cell.x + LANE, cell.z + LANE, cell.w - 2 * LANE, cell.d - 2 * LANE], i * 4);
    start.set([car.start, car.speed, 0], i * 3);
    color.set(car.color).toArray(paint, i * 3);
  });
  const group = new Object3D();
  const still = new Matrix4();
  const trash: { dispose: () => void }[] = [];
  for (const [shape, paintWith] of [[carShape, material], [beamShape, beam]] as const) {
    shape.setAttribute("aLoop", new InstancedBufferAttribute(loop, 4));
    shape.setAttribute("aDrive", new InstancedBufferAttribute(start, 3));
    shape.setAttribute("aPaint", new InstancedBufferAttribute(paint, 3));
    const mesh = new InstancedMesh(shape, paintWith, n);
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, still);
    mesh.frustumCulled = false;
    mesh.renderOrder = paintWith === beam ? 3 : 0;
    if (n) group.add(mesh);
    trash.push(shape, paintWith, mesh);
  }
  return { group, dispose: () => trash.forEach((t) => t.dispose()) };
}
