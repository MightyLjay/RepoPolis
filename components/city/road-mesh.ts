// Draws roads as thin tubes merged into one mesh, so thousands of them are still one draw call.
import { BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from "three";
import { arch, type Road } from "../../lib/city/roads.ts";
import type { SharedUniforms } from "./buildings.ts";
import { ROAD_COLORS, mix } from "./theme.ts";

const SIDES = 5;
const TYPES = ["import", "link", "media", "tour"] as const;
/**
 * A road that passes right in front of the camera would hide the buildings behind a wide band. So it fades from this many
 * times its thickness away, and halfway there it's gone. The camera of a tour stays further than that from the stop's roof.
 */
const FADES_AT = 110;

export interface RoadMesh {
  mesh: Mesh;
  setNight: (night: number) => void;
  /** 0 = hidden, 1 = complete. Roads grow from the file that uses something to the one it uses. */
  reveal: (amount: number) => void;
  /** Fades the parts that are closer to the camera than this, so they don't hide the open building. 0 = fade nothing. */
  clearUpTo: (distance: number) => void;
  dispose: () => void;
}

export function createRoads(roads: Road[], uniforms: SharedUniforms): RoadMesh {
  const steps = roads.length > 600 ? 14 : 26;
  // Sixty roads to one building would bury it, so the more there are, the thinner they get.
  const crowd = roads.length > 600 ? 1 : Math.max(0.45, Math.min(1, Math.sqrt(16 / Math.max(1, roads.length))));
  const thickness = 0.055 * Math.min(2.6, Math.max(1, uniforms.uRadius.value / 38)) * crowd;
  const count = roads.length * (steps + 1) * SIDES;
  const position = new Float32Array(count * 3), info = new Float32Array(count * 4);
  const index: number[] = [];
  const along = new Vector3(), side = new Vector3(), up = new Vector3(), UP = new Vector3(0, 1, 0);
  let v = 0;

  for (const road of roads) {
    const points = arch(road, steps);
    const radius = thickness * (1 + 0.55 * Math.log2(road.count));
    let travelled = 0;
    const base = v;
    points.forEach((p, i) => {
      const next = points[Math.min(i + 1, steps)], before = points[Math.max(i - 1, 0)];
      along.set(next.x - before.x, next.y - before.y, next.z - before.z).normalize();
      side.crossVectors(along, UP);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      up.crossVectors(side, along);
      if (i > 0) travelled += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y, p.z - points[i - 1].z);
      for (let s = 0; s < SIDES; s++) {
        const angle = (s / SIDES) * Math.PI * 2;
        const c = Math.cos(angle) * radius, d = Math.sin(angle) * radius;
        position.set([p.x + side.x * c + up.x * d, p.y + side.y * c + up.y * d, p.z + side.z * c + up.z * d], v * 3);
        info.set([i / steps, travelled, TYPES.indexOf(road.type), road.estimated ? 1 : 0], v * 4);
        v++;
      }
    });
    for (let i = 0; i < steps; i++) {
      for (let s = 0; s < SIDES; s++) {
        const a = base + i * SIDES + s, b = base + i * SIDES + ((s + 1) % SIDES);
        index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("aInfo", new Float32BufferAttribute(info, 4));
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    transparent: true,
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      uTime: uniforms.uTime,
      uReveal: { value: 0 },
      uClear: { value: 0 },
      uNear: { value: thickness * FADES_AT },
      uNight: uniforms.uNight,
      uColors: { value: TYPES.map(() => new Color()) },
      uOpacity: { value: roads.length > 600 ? 0.5 : 0.92 },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute vec4 aInfo; varying vec4 vInfo; varying float vAway;
      void main() {
        vInfo = aInfo;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vAway = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime; uniform float uReveal; uniform float uNight; uniform float uOpacity; uniform float uClear; uniform float uNear; uniform vec3 uColors[4];
      varying float vAway;
      varying vec4 vInfo; // how far along (0 to 1), distance, type, estimated
      void main() {
        if (vInfo.x > uReveal) discard;
        // An estimated road is dashed: we found it by searching text, so it may be wrong.
        if (vInfo.w > 0.5 && fract(vInfo.y * 0.9) > 0.58) discard;
        vec3 color = vInfo.z < 0.5 ? uColors[0] : vInfo.z < 1.5 ? uColors[1] : vInfo.z < 2.5 ? uColors[2] : uColors[3];
        // Light travels towards the file being used.
        float pulse = pow(1.0 - abs(fract(vInfo.y * 0.07 - uTime * 0.32) * 2.0 - 1.0), 14.0);
        color = mix(color, vec3(1.0, 0.82, 0.42), pulse * 0.9) * (1.0 + uNight * pulse);
        float clear = uClear > 0.0 ? mix(0.07, 1.0, smoothstep(uClear * 0.8, uClear, vAway)) : 1.0;
        clear *= smoothstep(uNear * 0.5, uNear, vAway);
        gl_FragColor = vec4(color, uOpacity * clear);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    setNight: (night) => TYPES.forEach((type, i) => mix(ROAD_COLORS[type], night, material.uniforms.uColors.value[i])),
    clearUpTo: (distance) => { material.uniforms.uClear.value = distance; },
    reveal: (amount) => { material.uniforms.uReveal.value = amount * 1.001; },
    dispose: () => { geometry.dispose(); material.dispose(); },
  };
}
