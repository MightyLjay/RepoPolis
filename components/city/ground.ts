// Everything the buildings stand on: sea, island, streets, pavements and trees.
import { Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Object3D, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type BufferGeometry, type IUniform, type Material } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { colorOf } from "../../lib/city/colors.ts";
import { PAVEMENT_TOP, type CityPlan } from "../../lib/city/layout.ts";
import { ISLAND_CORNER, SHORE, plantTrees, type Tree } from "../../lib/city/scenery.ts";
import type { SharedUniforms } from "./buildings.ts";
import { instanced, roundedBlock } from "./geometry.ts";
import { THEME, mix } from "./theme.ts";

/** How far the sand reaches beyond the grass. */
const BEACH = 1.3;

export interface Ground {
  group: Object3D;
  setNight: (night: number) => void;
  /** Makes the sea at least this wide to every side. */
  widenSea: (reach: number) => void;
  dispose: () => void;
}

export function createGround(plan: CityPlan, uniforms: SharedUniforms): Ground {
  const group = new Object3D();
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(thing: T): T => (trash.push(thing), thing);
  const g = plan.ground;

  // --- The sea, with rings along the coast like the ones on old printed maps ---
  const sea = keep(new ShaderMaterial({
    fog: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      uTime: uniforms.uTime,
      uWater: { value: new Color() },
      uShallow: { value: new Color() },
      uHalf: { value: [g.w / 2 + SHORE + BEACH, g.d / 2 + SHORE + BEACH] },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying vec2 vAt;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vAt = world.xz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime; uniform vec3 uWater; uniform vec3 uShallow; uniform vec2 uHalf;
      varying vec2 vAt;
      float shore(vec2 p) { vec2 q = abs(p) - uHalf + ${ISLAND_CORNER.toFixed(1)}; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${ISLAND_CORNER.toFixed(1)}; }
      void main() {
        float d = shore(vAt) + sin(vAt.x * 0.35 + uTime * 0.5) * 0.35 + cos(vAt.y * 0.41 - uTime * 0.4) * 0.35;
        vec3 color = mix(uShallow, uWater, smoothstep(0.0, 22.0, d));
        // Rings get thinner, fainter and further apart away from the coast.
        float ring = sqrt(max(d, 0.0)) * 1.55 - uTime * 0.05;
        float soft = fwidth(ring) * 1.2;
        float width = mix(0.11, 0.02, smoothstep(0.0, 26.0, d));
        float line = 1.0 - smoothstep(width, width + soft, abs(fract(ring) - 0.5));
        color = mix(color, uShallow * 1.22, line * 0.7 * (1.0 - smoothstep(16.0, 30.0, d)));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
  const seaMesh = new Mesh(keep(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), sea);
  const seaWidth = Math.max(900, plan.radius * 16);
  seaMesh.scale.setScalar(seaWidth);
  seaMesh.position.y = -0.9;
  group.add(seaMesh);

  // --- The island: a beach, grass, then a slab of street the districts sit on ---
  const sand = keep(new MeshLambertMaterial());
  const grass = keep(new MeshLambertMaterial());
  const street = keep(new MeshLambertMaterial());
  const flat = (radius: number, w: number, d: number, bottom: number, height: number, material: Material) => {
    const shape = keep(roundedBlock(radius, 8));
    // These are single blocks, so the fixed part can be baked into the corners.
    const position = shape.getAttribute("position"), fixed = shape.getAttribute("fixedPart");
    for (let i = 0; i < position.count; i++) position.setXYZ(i, position.getX(i) * w + fixed.getX(i), position.getY(i) * height, position.getZ(i) * d + fixed.getZ(i));
    const mesh = new Mesh(shape, material);
    mesh.position.set(g.x + g.w / 2, bottom, g.z + g.d / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  flat(ISLAND_CORNER + BEACH, g.w + 2 * (SHORE + BEACH), g.d + 2 * (SHORE + BEACH), -1.2, 0.52, sand);
  flat(ISLAND_CORNER, g.w + 2 * SHORE, g.d + 2 * SHORE, -1.2, 1.16, grass);
  flat(1.6, g.w + 1, g.d + 1, -0.5, 0.5, street);

  // --- Pavements. Seen from far away they grow into simple blocks that stand for the whole district ---
  const block = keep(roundedBlock(0.55));
  const pavementShape = keep(instanced(block));
  const n = plan.districts.length;
  const size = new Float32Array(n * 4), tint = new Float32Array(n * 3);
  const pavement = keep(new MeshLambertMaterial());
  pavement.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec3 fixedPart; attribute vec4 aSize; attribute vec3 aTint; uniform float uFar;
        varying vec3 vTint; varying float vHigh;`)
      .replace("#include <begin_vertex>", /* glsl */ `
        float tall = ${PAVEMENT_TOP} + aSize.y * uFar;
        vec3 transformed = vec3(position.x * aSize.x, position.y * tall, position.z * aSize.z) + fixedPart;
        vTint = aTint; vHigh = uFar;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTint; varying float vHigh;")
      .replace("#include <color_fragment>", "diffuseColor.rgb = mix(diffuseColor.rgb, vTint, mix(0.07, 0.72, vHigh));");
  };
  const pavementMesh = new InstancedMesh(pavementShape, pavement, n);
  const matrix = new Matrix4(), paint = new Color();
  plan.districts.forEach(({ rect, mass, district }, i) => {
    size.set([rect.w, mass, rect.d, 0], i * 4);
    const main = Object.keys(district.languages).find((l) => colorOf(l) !== colorOf("other")) ?? "other";
    paint.set(colorOf(main)).toArray(tint, i * 3);
    pavementMesh.setMatrixAt(i, matrix.makeTranslation(rect.x + rect.w / 2, 0, rect.z + rect.d / 2));
  });
  pavementShape.setAttribute("aSize", new InstancedBufferAttribute(size, 4));
  pavementShape.setAttribute("aTint", new InstancedBufferAttribute(tint, 3));
  pavementMesh.receiveShadow = true;
  pavementMesh.frustumCulled = false;
  group.add(pavementMesh);

  // --- Parks at the end of long blocks ---
  const parks = plan.districts.flatMap((p) => (p.park ? [p.park] : []));
  const parkShape = keep(instanced(block));
  const parkSize = new Float32Array(parks.length * 4);
  const parkMaterial = keep(new MeshLambertMaterial());
  parkMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 fixedPart; attribute vec4 aSize;")
      .replace("#include <begin_vertex>", `vec3 transformed = vec3(position.x * aSize.x, position.y * ${PAVEMENT_TOP * 0.7}, position.z * aSize.z) + fixedPart;`);
  };
  const parkMesh = new InstancedMesh(parkShape, parkMaterial, parks.length);
  parks.forEach((p, i) => {
    parkSize.set([p.w, 0, p.d, 0], i * 4);
    parkMesh.setMatrixAt(i, matrix.makeTranslation(p.x + p.w / 2, 0, p.z + p.d / 2));
  });
  parkShape.setAttribute("aSize", new InstancedBufferAttribute(parkSize, 4));
  parkMesh.receiveShadow = true;
  parkMesh.frustumCulled = false;
  if (parks.length) group.add(parkMesh);

  // --- Dashed lines in the middle of the streets. Each district draws its own half of them ---
  const lines = keep(new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uMarking: { value: new Color() } },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute vec3 aCell; varying vec2 vAt; varying vec2 vEdge; varying vec3 vCell;
      void main() {
        vec3 p = vec3(position.x * aCell.x, 0.0, position.z * aCell.y);
        vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
        vAt = world.xz; vEdge = p.xz;  vCell = aCell;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uMarking; varying vec2 vAt; varying vec2 vEdge; varying vec3 vCell;
      void main() {
        // Distance to the sides is worked out here, because it doesn't change evenly across the square.
        vec2 toSide = vCell.xy * 0.5 - abs(vEdge);
        bool alongX = toSide.y < toSide.x;
        float edge = min(toSide.x, toSide.y);
        float at = alongX ? vAt.x : vAt.y;
        float soft = fwidth(edge) + 0.004;
        float line = 1.0 - smoothstep(0.045, 0.045 + soft, edge);
        float dash = step(0.5, fract(at * 0.7));
        float corner = step(1.2, max(toSide.x, toSide.y)); // no lines across junctions
        // Zebra crossings, where the pavement reaches a junction.
        float along = max(toSide.x, toSide.y);
        float zebra = vCell.z * step(1.2, along) * step(along, 1.85) * step(0.12, edge) * step(edge, 0.98);
        zebra *= smoothstep(0.25, 0.25 + soft * 3.5, abs(fract(edge * 3.4) - 0.5)) * 0.75;
        line *= step(1.95, along) + (1.0 - vCell.z); // the dashes stop before a crossing
        float alpha = max(line * dash * corner, zebra) * (1.0 - smoothstep(0.15, 0.6, soft));
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(uMarking, alpha * 0.9);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
  const lineShape = keep(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const blocks = [...(plan.quarters.length ? plan.quarters : []), ...plan.districts.map((p) => p.cell)];
  const cells = new Float32Array(blocks.length * 3);
  const lineMesh = new InstancedMesh(lineShape, lines, blocks.length);
  blocks.forEach((cell, i) => {
    cells.set([cell.w, cell.d, i < plan.quarters.length ? 0 : 1], i * 3); // only districts have crossings
    lineMesh.setMatrixAt(i, matrix.makeTranslation(cell.x + cell.w / 2, 0.03, cell.z + cell.d / 2));
  });
  lineShape.setAttribute("aCell", new InstancedBufferAttribute(cells, 3));
  lineMesh.frustumCulled = false;
  group.add(lineMesh);

  // --- Trees ---
  const trees = plantTrees(plan);
  const plant = (kind: Tree[], crowns: BufferGeometry[]) => {
    const parts = [new CylinderGeometry(0.05, 0.07, 0.5, 5).translate(0, 0.25, 0), ...crowns].map((part) => {
      const loose = part.index ? part.toNonIndexed() : part.clone();
      part.dispose();
      return loose;
    });
    const shape = keep(mergeGeometries(parts));
    parts.forEach((p) => p.dispose());
    const leaves = keep(new MeshLambertMaterial({ flatShading: true }));
    const mesh = keep(new InstancedMesh(shape, leaves, kind.length));
    kind.forEach((t, i) => {
      const onPavement = t.x > g.x && t.x < g.x + g.w && t.z > g.z && t.z < g.z + g.d;
      const wide = t.size * (0.88 + ((i * 0.41) % 1) * 0.24);
      matrix.makeRotationY(i * 2.4).scale(stretch.set(wide, t.size, wide)).setPosition(t.x, onPavement ? PAVEMENT_TOP : -0.04, t.z);
      mesh.setMatrixAt(i, matrix);
      // A little variety, so the park doesn't look stamped.
      mesh.setColorAt(i, paint.setHSL(0, 0, 0.84 + ((i * 0.618) % 1) * 0.3));
    });
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    if (kind.length) group.add(mesh);
    return leaves;
  };
  const stretch = new Vector3();
  const pointed = plant(trees.filter((t) => !t.round), [new ConeGeometry(0.46, 0.8, 7).translate(0, 0.78, 0), new ConeGeometry(0.33, 0.7, 7).translate(0, 1.2, 0)]);
  const rounded = plant(trees.filter((t) => t.round), [new IcosahedronGeometry(0.44, 1).scale(1, 0.95, 1).translate(0, 0.85, 0)]);

  const color = (u: IUniform | undefined) => u!.value as Color;
  return {
    group,
    setNight: (night) => {
      mix(THEME.water, night, color(sea.uniforms.uWater));
      mix(THEME.shallow, night, color(sea.uniforms.uShallow));
      mix(THEME.marking, night, color(lines.uniforms.uMarking));
      mix(THEME.sand, night, sand.color);
      mix(THEME.grass, night, grass.color);
      parkMaterial.color.copy(grass.color);
      mix(THEME.street, night, street.color);
      mix(THEME.pavement, night, pavement.color);
      mix(THEME.tree, night, pointed.color);
      mix(THEME.roundTree, night, rounded.color);
    },
    widenSea: (reach) => seaMesh.scale.setScalar(Math.max(seaWidth, reach * 2)),
    dispose: () => {
      trash.forEach((t) => t.dispose());
      for (const mesh of [pavementMesh, parkMesh, lineMesh]) mesh.dispose();
    },
  };
}
