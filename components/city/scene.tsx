"use client";

// The 3D view of the city. It only draws what it's told to: what's selected, lit up or shown as a
// road is decided by the page around it.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type Ref } from "react";
import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, Raycaster, ShaderMaterial, Vector2, type PerspectiveCamera } from "three";
import { sunkHeight, type CityPlan } from "../../lib/city/layout.ts";
import { pick, type HeightNow, type Pick } from "../../lib/city/picking.ts";
import type { Road } from "../../lib/city/roads.ts";
import { createBuildings, createUniforms, type SharedUniforms } from "./buildings.ts";
import { CameraRig, FIELD_OF_VIEW, type CameraHandle, type StartAt } from "./camera.tsx";
import { createGround } from "./ground.ts";
import { createRoads } from "./road-mesh.ts";
import type { Sign } from "../../lib/city/signs.ts";
import { SignLayer, SignMover } from "./signs.tsx";
import { createAnswerGlow, createStreetLife } from "./street-life.ts";
import { THEME, mix } from "./theme.ts";
import { createTraffic } from "./traffic.ts";

export interface SceneProps {
  plan: CityPlan;
  night: boolean;
  /** Building index → 1 for lit up. When there are any, all the others are dimmed. */
  lit: Set<number>;
  selected: number | null;
  hovered: number | null;
  roads: Road[];
  /** Changes whenever the roads should grow again, for example for another building. */
  roadsKey: string;
  signs: Sign[];
  covered: number;
  coveredBelow: number;
  reducedMotion: boolean;
  showcase?: boolean;
  startAt?: StartAt | null;
  camera: Ref<CameraHandle>;
  onHover?: (pick: Pick, x: number, y: number) => void;
  onPick?: (pick: Pick) => void;
  onSign?: (sign: Sign) => void;
}

export function Scene(props: SceneProps) {
  const layer = useRef<HTMLDivElement>(null);
  const far = useRef(0);
  const home = useRef(props.plan.radius * 3);
  const hidden = useRef(0);
  return (
    <div className="scene">
      <Canvas
        shadows="percentage"
        dpr={[1, 1.75]}
        camera={{ fov: FIELD_OF_VIEW, near: 0.5, far: Math.max(2000, props.plan.radius * 20), position: [40, 40, 40] }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        role="img"
        aria-label={`A 3D city with ${props.plan.buildings.length} buildings in ${props.plan.districts.length} districts. The list view has the same information as text.`}
      >
        <City {...props} far={far} home={home} />
        <CameraRig plan={props.plan} handle={props.camera} covered={props.covered} coveredBelow={props.coveredBelow} reducedMotion={props.reducedMotion} showcase={!!props.showcase} home={home} startAt={props.startAt} height={heightNow(props.lit, props.selected)} />
        <SignMover signs={props.signs} layer={layer} hidden={hidden} />
      </Canvas>
      <SignLayer signs={props.signs} layer={layer} onPick={props.onSign} />
    </div>
  );
}

function City({ plan, night, lit, selected, hovered, roads, roadsKey, reducedMotion, showcase, onHover, onPick, far, home }: SceneProps & { far: { current: number }; home: { current: number } }) {
  const { gl, scene, camera } = useThree();
  const uniforms = useMemo(() => createUniforms(plan.radius), [plan]);
  const buildings = useMemo(() => createBuildings(plan, uniforms), [plan, uniforms]);
  const ground = useMemo(() => createGround(plan, uniforms), [plan, uniforms]);
  const traffic = useMemo(() => createTraffic(plan, uniforms), [plan, uniforms]);
  const life = useMemo(() => createStreetLife(plan, uniforms), [plan, uniforms]);
  // While the glow fades away after an answer closes, it still needs to know where it was.
  const lastLit = useRef(lit);
  if (lit.size) lastLit.current = lit;
  const glow = useMemo(() => createAnswerGlow(plan, lastLit.current, uniforms), [plan, lastLit.current, uniforms]);
  const network = useMemo(() => createRoads(roads, uniforms), [roadsKey, uniforms]);
  const revealed = useRef(0);
  const nightNow = useRef(-1);
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const dome = useRef<Mesh>(null);

  useEffect(() => () => buildings.dispose(), [buildings]);
  useEffect(() => () => ground.dispose(), [ground]);
  useEffect(() => () => traffic.dispose(), [traffic]);
  useEffect(() => () => life.dispose(), [life]);
  useEffect(() => () => glow.dispose(), [glow]);
  useEffect(() => {
    revealed.current = reducedMotion ? 1 : 0;
    nightNow.current = Math.min(nightNow.current, 0.999) - 0.0001; // repaint the new roads for the time of day
    return () => network.dispose();
  }, [network, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) uniforms.uGrow.value = 1;
  }, [uniforms, reducedMotion]);

  // Light up what matters and dim the rest.
  useEffect(() => {
    for (const b of plan.buildings) {
      const strong = b.index === selected || lit.has(b.index);
      const near = b.index === hovered;
      // Around one chosen building the rest steps back a little. Around an answer, a lot.
      buildings.setLight(b.index, strong ? 1 : near ? 0.45 : lit.size ? -1 : selected !== null ? -0.35 : 0);
    }
  }, [plan, buildings, lit, selected, hovered]);

  useEffect(() => {
    // Lets a test time how long one frame takes. Left out of the real site.
    if (process.env.NODE_ENV === "development") Object.assign(window, { cityTest: { gl, scene, camera, uniforms } });
  }, [gl, scene, camera, uniforms]);

  useEffect(() => {
    scene.fog = new Fog(0xffffff, plan.radius * 3, plan.radius * 9);
    gl.shadowMap.autoUpdate = false;
    return () => { scene.fog = null; };
  }, [gl, scene, plan]);

  const sinking = useRef(0);
  useEffect(() => {
    // Shadows follow while buildings sink, and once more while they come back up.
    const timer = setTimeout(() => { sinking.current = lit.size; }, 1500);
    if (lit.size) sinking.current = lit.size;
    return () => clearTimeout(timer);
  }, [lit]);

  usePointer(plan, far, heightNow(lit, selected), onHover, onPick);

  const skyMaterial = useMemo(() => createSky(), []);
  useEffect(() => () => skyMaterial.dispose(), [skyMaterial]);

  useFrame((_, delta) => {
    const seconds = Math.min(delta, 0.1); // after switching tabs, don't jump ahead
    if (!reducedMotion) uniforms.uTime.value += seconds;

    if (uniforms.uGrow.value < 1) {
      uniforms.uGrow.value = Math.min(1, uniforms.uGrow.value + seconds / 2.4);
      gl.shadowMap.needsUpdate = true;
    }
    const focus = lit.size ? 1 : 0;
    uniforms.uFocus.value = reducedMotion ? focus : uniforms.uFocus.value + (focus - uniforms.uFocus.value) * (1 - Math.exp(-seconds * 3.2));
    if (revealed.current < 1) revealed.current = Math.min(1, revealed.current + seconds / 0.9);
    network.reveal(revealed.current);

    // Zoomed far out, the buildings sink and each district becomes one simple block.
    const distance = camera.position.length();
    const farGoal = showcase ? 0 : smooth(home.current * 1.5, home.current * 2, distance);
    const fog = scene.fog as Fog | null;
    if (fog) { fog.near = home.current * 1.3; fog.far = home.current * 6; }
    if (Math.abs(farGoal - uniforms.uFar.value) > 0.001) {
      uniforms.uFar.value = farGoal;
      far.current = farGoal;
      gl.shadowMap.needsUpdate = true;
    }

    // Day and night. Shadows don't move, so the shadow map is only drawn again when something does.
    const goal = night ? 1 : 0;
    if (nightNow.current !== goal) {
      const before = Math.max(0, nightNow.current);
      const now = nightNow.current < -0.5 || reducedMotion || Math.abs(goal - before) < 0.004 ? goal : before + (goal - before) * (1 - Math.exp(-seconds * 3.2));
      nightNow.current = now;
      uniforms.uNight.value = now;
      mix(THEME.plaster, now, uniforms.uPlaster.value);
      mix(THEME.glass, now, uniforms.uGlass.value);
      ground.setNight(now);
      network.setNight(now);
      mix(THEME.skyTop, now, skyMaterial.uniforms.uTop.value);
      mix(THEME.skyLow, now, skyMaterial.uniforms.uLow.value);
      skyMaterial.uniforms.uNight.value = now;
      (scene.fog as Fog | null)?.color.copy(skyMaterial.uniforms.uLow.value);
      mix(THEME.sun, now, sun.current!.color);
      sun.current!.intensity = 2.5 - 1.5 * now;
      mix(THEME.ambientUp, now, sky.current!.color);
      mix(THEME.ambientDown, now, sky.current!.groundColor);
      sky.current!.intensity = 1.75 - 0.35 * now;
    }
    if (buildings.update(seconds) && lit.size + sinking.current > 0) gl.shadowMap.needsUpdate = true;
    dome.current?.position.copy(camera.position);
  });

  const reach = plan.radius + 8;
  return (
    <>
      <mesh ref={dome} material={skyMaterial} scale={(camera as PerspectiveCamera).far * 0.9} renderOrder={-1} frustumCulled={false}>
        <sphereGeometry args={[1, 24, 16]} />
      </mesh>
      <hemisphereLight ref={sky} />
      <directionalLight
        ref={sun}
        castShadow
        position={[-reach * 0.7, reach * 1.35, reach * 0.5]}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.07}
        shadow-radius={3}
      >
        <orthographicCamera attach="shadow-camera" args={[-reach, reach, reach, -reach, 1, reach * 4]} />
      </directionalLight>
      <primitive object={ground.group} />
      <primitive object={buildings.group} />
      <primitive object={traffic.group} />
      <primitive object={life.group} />
      <primitive object={glow.mesh} />
      <primitive object={network.mesh} />
    </>
  );
}

/** Buildings outside an answer are sunk, except the one that's open in the panel. */
export const heightNow = (lit: Set<number>, selected: number | null): HeightNow => (b) =>
  lit.size && !lit.has(b.index) && b.index !== selected ? sunkHeight(b.h) : b.h;

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

function createSky(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { uTop: { value: new Color() }, uLow: { value: new Color() }, uNight: { value: 0 } },
    vertexShader: "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uLow; uniform float uNight; varying vec3 vAt;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        vec3 at = normalize(vAt);
        vec3 color = mix(uLow, uTop, smoothstep(0.0, 0.55, at.y));
        vec3 grid = floor(at * 150.0);
        float star = step(0.9975, hash(grid)) * (1.0 - smoothstep(0.1, 0.5, length(fract(at * 150.0) - 0.5)));
        color += star * uNight * smoothstep(0.04, 0.3, at.y) * 0.8;
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Turns mouse and finger events into "this building" or "this district". */
function usePointer(plan: CityPlan, far: { current: number }, height: HeightNow, onHover: SceneProps["onHover"], onPick: SceneProps["onPick"]) {
  const { gl, camera } = useThree();
  const handlers = useRef({ onHover, onPick });
  handlers.current = { onHover, onPick };
  const waiting = useRef<PointerEvent | null>(null);
  const tools = useMemo(() => ({ caster: new Raycaster(), at: new Vector2() }), []);

  const find = (e: PointerEvent | MouseEvent): Pick => {
    const box = gl.domElement.getBoundingClientRect();
    tools.at.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    tools.caster.setFromCamera(tools.at, camera);
    return pick(plan, tools.caster.ray, far.current > 0.5, height);
  };

  useEffect(() => {
    const canvas = gl.domElement;
    let pressed: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { pressed = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => { if (e.pointerType !== "touch" && !e.buttons) waiting.current = e; };
    const up = (e: PointerEvent) => {
      // A drag moves the map. Only a press that stays put is a click.
      if (pressed && e.button === 0 && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 6) handlers.current.onPick?.(find(e));
      pressed = null;
    };
    const leave = () => { waiting.current = null; handlers.current.onHover?.(null, 0, 0); }; // also while zooming: the city moves away under the mouse
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("wheel", leave, { passive: true });
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("wheel", leave);
    };
  });

  // At most one look-up per frame, however fast the mouse reports.
  useFrame(() => {
    const e = waiting.current;
    if (!e || !handlers.current.onHover) return;
    waiting.current = null;
    const found = find(e);
    gl.domElement.style.cursor = found ? "pointer" : "grab";
    handlers.current.onHover(found, e.clientX, e.clientY);
  });
}
