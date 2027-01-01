"use client";

// The 3D view of the city. It only draws what it's told to: what's selected, lit up or shown as a
// road is decided by the page around it.
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type Ref } from "react";
import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, Raycaster, ShaderMaterial, Vector2, Vector3, type PerspectiveCamera } from "three";
import { makeWay, withOpen, type Aside, type OpenPlace } from "../../lib/city/floors.ts";
import { sunkHeight, type CityPlan } from "../../lib/city/layout.ts";
import { pick, type HeightNow, type Pick } from "../../lib/city/picking.ts";
import type { Road } from "../../lib/city/roads.ts";
import { createBuildings, createUniforms } from "./buildings.ts";
import { CameraRig, FIELD_OF_VIEW, type CameraHandle, type StartAt } from "./camera.tsx";
import { createGround } from "./ground.ts";
import { createOpenBuilding } from "./open-building.ts";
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
  /** The folder or file that's opened up into floors. */
  open?: OpenPlace | null;
  /** The key of the floor the mouse is on, here or in the panel. */
  litFloor?: string | null;
  roads: Road[];
  /** Changes whenever the roads should grow again, for example for another building. */
  roadsKey: string;
  signs: Sign[];
  covered: number;
  coveredBelow: number;
  coveredAbove?: number;
  /** How far the left side of the camera buttons is from the right of the picture, in pixels. 0 without buttons. */
  cameraButtons?: number;
  reducedMotion: boolean;
  showcase?: boolean;
  /** Something covers the city, like the code window. Then nothing is drawn, which saves battery. */
  paused?: boolean;
  /** Called with true when the graphics card drops the city, and with false when it's back. */
  onLost?: (lost: boolean) => void;
  /** Called once, when the whole city is made and the first picture of it comes next. */
  onBuilt?: () => void;
  startAt?: StartAt | null;
  camera: Ref<CameraHandle>;
  onHover?: (pick: Pick, x: number, y: number) => void;
  onPick?: (pick: Pick) => void;
  onSign?: (sign: Sign) => void;
  onSignHover?: (sign: Sign | null) => void;
}

const NOBODY: Aside = new Map();

export function Scene(props: SceneProps) {
  const layer = useRef<HTMLDivElement>(null);
  const far = useRef(0);
  const home = useRef(props.plan.radius * 3);
  const { plan, lit, selected } = props;
  const open = props.open ?? null;
  const aside = useMemo(() => (open ? makeWay(plan, open) : NOBODY), [plan, open]);
  const view = useMemo(() => withOpen(plan, open), [plan, open]);
  const height = heightNow(plan, lit, selected, aside);
  return (
    <div className="scene">
      <Canvas
        shadows="percentage"
        frameloop={props.paused ? "never" : "always"}
        dpr={[1, 1.75]}
        camera={{ fov: FIELD_OF_VIEW, near: 0.5, far: Math.max(2000, props.plan.radius * 20), position: [40, 40, 40] }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        role="img"
        aria-label={`A 3D city with ${props.plan.buildings.length} buildings in ${props.plan.districts.length} districts.${props.showcase ? "" : " The list view has the same information as text."}`}
      >
        <City {...props} open={open} aside={aside} height={height} far={far} home={home} />
        <CameraRig plan={plan} view={view} open={open} handle={props.camera} covered={props.covered} coveredBelow={props.coveredBelow} coveredAbove={props.coveredAbove ?? 0} reducedMotion={props.reducedMotion} showcase={!!props.showcase} home={home} startAt={props.startAt} height={height} />
        <SignMover signs={props.signs} layer={layer} covered={props.covered} coveredBelow={props.coveredBelow} cameraButtons={props.cameraButtons ?? 0} />
      </Canvas>
      <SignLayer signs={props.signs} layer={layer} active={props.litFloor ? `f:${props.litFloor}` : null} onPick={props.onSign} onHover={props.onSignHover} />
    </div>
  );
}

interface CityProps extends SceneProps {
  open: OpenPlace | null;
  aside: Aside;
  height: HeightNow;
  far: { current: number };
  home: { current: number };
}

function City({ plan, night, lit, selected, hovered, open, aside, height, litFloor, roads, roadsKey, reducedMotion, showcase, onHover, onPick, onLost, onBuilt, far, home }: CityProps) {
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
  const opened = useMemo(() => open && createOpenBuilding(open, uniforms), [open, uniforms]);
  const revealed = useRef(0);
  const nightNow = useRef(-1);
  const tools = useMemo(() => ({ roof: new Vector3() }), []);
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const dome = useRef<Mesh>(null);

  useEffect(() => () => buildings.dispose(), [buildings]);
  useEffect(() => () => ground.dispose(), [ground]);
  useEffect(() => () => traffic.dispose(), [traffic]);
  useEffect(() => () => life.dispose(), [life]);
  useEffect(() => () => glow.dispose(), [glow]);
  useEffect(() => () => opened?.dispose(), [opened]);
  useEffect(() => {
    const floor = open?.floors.findIndex((f) => f.key === litFloor) ?? -1;
    opened?.setHover(floor === -1 ? null : floor);
  }, [open, opened, litFloor]);
  useEffect(() => {
    revealed.current = reducedMotion ? 1 : 0;
    nightNow.current = Math.min(nightNow.current, 0.999) - 0.0001; // repaint the new roads for the time of day
    return () => network.dispose();
  }, [network, reducedMotion]);

  useEffect(() => {
    if (reducedMotion) uniforms.uGrow.value = 1;
  }, [uniforms, reducedMotion]);

  useEffect(() => onBuilt?.(), [onBuilt]);

  // Light up what matters and dim the rest.
  useEffect(() => {
    for (const b of plan.buildings) {
      const strong = b.index === selected || lit.has(b.index);
      const near = b.index === hovered;
      const sinks = aside.get(b.index);
      // Around one chosen building the rest steps back a little. Around an answer, a lot.
      buildings.setLight(b.index, sinks === 2 ? -2 : strong ? 1 : sinks ? -1 : near ? 0.45 : lit.size ? -1 : selected !== null || open ? -0.35 : 0);
    }
  }, [plan, buildings, lit, selected, hovered, open, aside]);

  useEffect(() => {
    // Lets a test time how long one frame takes. Left out of the real site.
    if (process.env.NODE_ENV === "development") Object.assign(window, { cityTest: { gl, scene, camera, uniforms } });
  }, [gl, scene, camera, uniforms]);

  const tellLost = useRef(onLost);
  tellLost.current = onLost;
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = () => tellLost.current?.(true);
    const back = () => {
      gl.shadowMap.needsUpdate = true; // the shadows were in the memory that got lost
      tellLost.current?.(false);
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", back);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", back);
    };
  }, [gl]);

  useEffect(() => {
    scene.fog = new Fog(0xffffff, plan.radius * 3, plan.radius * 9);
    gl.shadowMap.autoUpdate = false;
    return () => { scene.fog = null; };
  }, [gl, scene, plan]);

  const sinking = useRef(0);
  useEffect(() => {
    // Shadows follow while buildings sink, and once more while they come back up.
    const moved = lit.size + aside.size;
    const timer = setTimeout(() => { sinking.current = moved; }, 1500);
    if (moved) sinking.current = moved;
    return () => clearTimeout(timer);
  }, [lit, aside]);

  useEffect(() => life.makeWay(aside), [life, aside]);

  usePointer(plan, far, height, open, onHover, onPick);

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
    if (open) tools.roof.set(open.x, open.h, open.z).applyMatrix4(camera.matrixWorldInverse);
    network.clearUpTo(open ? Math.max(0, -tools.roof.z - Math.max(open.w, open.d) * 0.35) : 0);

    // Zoomed far out, the buildings sink and each district becomes one simple block.
    const distance = camera.position.length();
    const farGoal = showcase ? 0 : smooth(home.current * 1.5, home.current * 2, distance);
    const fog = scene.fog as Fog | null;
    if (fog && fog.far !== home.current * 6) {
      fog.near = home.current * 1.3;
      fog.far = home.current * 6;
      // On a narrow screen you stand further back. The sea has to go on until the haze hides it, also after zooming out, or
      // its edge would show as a straight line in the sky.
      ground.widenSea(home.current * 11);
      const eye = camera as PerspectiveCamera;
      eye.far = Math.max(eye.far, home.current * 7);
      eye.updateProjectionMatrix();
      dome.current?.scale.setScalar(eye.far * 0.9);
    }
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
    if (opened?.update(seconds, reducedMotion)) gl.shadowMap.needsUpdate = true;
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
      {opened && <primitive object={opened.group} />}
      <primitive object={traffic.group} />
      <primitive object={life.group} />
      <primitive object={glow.mesh} />
      <primitive object={network.mesh} />
    </>
  );
}

/** Buildings outside an answer are sunk, and so is everything that could hide the open building. */
const heightNow = (plan: CityPlan, lit: Set<number>, selected: number | null, aside: Aside): HeightNow => (b) => {
  if (aside.get(b.index) === 2) return 0;
  if (lit.has(b.index) || b.index === selected || b.index >= plan.buildings.length) return b.h; // the last one is the open building itself
  return aside.has(b.index) || lit.size ? sunkHeight(b.h) : b.h;
};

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

/** Turns mouse and finger events into "this building", "this district" or "this floor". */
function usePointer(plan: CityPlan, far: { current: number }, height: HeightNow, open: OpenPlace | null, onHover: SceneProps["onHover"], onPick: SceneProps["onPick"]) {
  const { gl, camera } = useThree();
  const handlers = useRef({ onHover, onPick });
  handlers.current = { onHover, onPick };
  const waiting = useRef<PointerEvent | null>(null);
  // Kept outside the effect below, which starts again whenever the page redraws. A hover that arrived
  // between pressing and letting go redrew it, and the click was forgotten.
  const pressed = useRef<{ x: number; y: number } | null>(null);
  const tools = useMemo(() => ({ caster: new Raycaster(), at: new Vector2() }), []);

  const find = (e: PointerEvent | MouseEvent): Pick => {
    const box = gl.domElement.getBoundingClientRect();
    tools.at.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    tools.caster.setFromCamera(tools.at, camera);
    return pick(plan, tools.caster.ray, far.current > 0.5, height, open);
  };

  useEffect(() => {
    const canvas = gl.domElement;
    const down = (e: PointerEvent) => { pressed.current = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => { if (e.pointerType !== "touch" && !e.buttons) waiting.current = e; };
    const up = (e: PointerEvent) => {
      // A drag moves the map. Only a press that stays put is a click.
      const at = pressed.current;
      if (at && e.button === 0 && Math.hypot(e.clientX - at.x, e.clientY - at.y) < 6) handlers.current.onPick?.(find(e));
      pressed.current = null;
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
