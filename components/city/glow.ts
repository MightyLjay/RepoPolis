// Soft patches on the ground: light under a street lamp, a glow around the buildings that answer a
// question, and the shadow where a building meets the pavement. All three are the same thing, a
// rectangle that fades out at its edges, so they share one small shader.
import { AdditiveBlending, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, NormalBlending, PlaneGeometry, ShaderMaterial } from "three";
import { PAVEMENT_TOP } from "../../lib/city/layout.ts";
import type { SharedUniforms } from "./buildings.ts";

export interface Patch {
  x: number;
  z: number;
  /** The part that has full strength. Zero gives a round spot. */
  w: number;
  d: number;
  /** How far it fades out beyond that. */
  reach: number;
}

interface Look {
  color: string;
  /** Shader code for how strong it is, from 0 to 1. It can use uNight and uFocus. */
  strength: string;
  /** Light adds to what's below it. A shadow covers it. */
  light: boolean;
  height?: number;
}

export function createPatches(patches: Patch[], uniforms: SharedUniforms, look: Look): { mesh: InstancedMesh; dispose: () => void } {
  const shape = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const size = new Float32Array(patches.length * 3);
  patches.forEach((p, i) => size.set([p.w / 2, p.d / 2, p.reach], i * 3));
  shape.setAttribute("aPatch", new InstancedBufferAttribute(size, 3));

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: look.light ? AdditiveBlending : NormalBlending,
    uniforms: { uNight: uniforms.uNight, uFocus: uniforms.uFocus, uGrow: uniforms.uGrow, uFar: uniforms.uFar, uColor: { value: new Color(look.color) } },
    vertexShader: /* glsl */ `
      attribute vec3 aPatch; varying vec2 vAt; varying vec3 vPatch;
      void main() {
        vAt = position.xz * 2.0 * (aPatch.xy + aPatch.z);
        vPatch = aPatch;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(vAt.x, 0.0, vAt.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; uniform float uFocus; uniform float uGrow; uniform float uFar; uniform vec3 uColor;
      varying vec2 vAt; varying vec3 vPatch;
      void main() {
        float away = length(max(abs(vAt) - vPatch.xy, 0.0)) / vPatch.z;
        float fade = 1.0 - clamp(away, 0.0, 1.0);
        float strength = fade * fade * (${look.strength}) * smoothstep(0.7, 1.0, uGrow) * (1.0 - uFar);
        if (strength < 0.004) discard;
        gl_FragColor = vec4(uColor, strength);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new InstancedMesh(shape, material, patches.length);
  const matrix = new Matrix4();
  patches.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeTranslation(p.x, look.height ?? PAVEMENT_TOP + 0.012, p.z)));
  mesh.frustumCulled = false;
  mesh.renderOrder = look.light ? 2 : 1; // shadows first, then light on top
  return { mesh, dispose: () => { shape.dispose(); material.dispose(); mesh.dispose(); } };
}
