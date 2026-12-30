"use client";

import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref, type RefObject } from "react";
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import type { CityPlan } from "../../lib/city/layout.ts";
import type { OpenPlace } from "../../lib/city/floors.ts";
import { buildingShot, cornersOf, frame, frameWithSigns, stopsShot, type Point, type StandingSign, type Stop } from "../../lib/city/framing.ts";
import { blockedBy, distanceToCity, insideBuilding, type HeightNow } from "../../lib/city/picking.ts";

const { ACTION } = CameraControlsImpl;

export interface CameraHandle {
  overview: (smooth?: boolean) => void;
  visitBuilding: (index: number) => void;
  visitDistrict: (index: number) => void;
  /** Moves back just far enough to see all of these buildings, with their signs. */
  showStops: (stops: Stop[]) => void;
  turn: (degrees: number) => void;
  zoom: (factor: number) => void;
}

export type StartAt = { kind: "building" | "district"; index: number } | { kind: "stops"; stops: Stop[] };

interface Props {
  plan: CityPlan;
  /** The plan with the open building in it. */
  view: CityPlan;
  open: OpenPlace | null;
  handle: Ref<CameraHandle>;
  /** Pixels covered by a panel on the right (or left, when negative), so the view centres on the rest. */
  covered: number;
  coveredBelow: number;
  reducedMotion: boolean;
  /** Turns slowly by itself, for the start page. */
  showcase: boolean;
  /** Filled in here: how far away the first view of the whole city is. The scene fades by it. */
  home: RefObject<number>;
  /** Fly here right after the first view, for a place that was opened before the city was on screen. */
  startAt?: StartAt | null;
  height: HeightNow;
}

export function CameraRig({ plan, view, open, handle, covered, coveredBelow, reducedMotion, showcase, home, startAt, height }: Props) {
  const controls = useRef<CameraControls>(null);
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  // The signs lie on top of the canvas. Listening on what holds both means you can also drag, scroll
  // and pinch when your finger or mouse happens to be on a sign.
  const picture = canvas.closest<HTMLElement>(".scene") ?? canvas;
  const shift = useRef({ x: 0, y: 0 });
  /** What the camera went to show. null once the visitor moved it by hand. */
  const showing = useRef<((camera: CameraHandle) => void) | null>(null);
  const lastFree = useRef({ x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, known: false });
  // On a phone the name tags would lie on top of the open building, so it moves over to leave them a column.
  const narrow = size.width < 600;
  const namesNext = open && narrow ? size.width * 0.42 : 0;
  // Only a view of the open building leaves that column free. When the camera sets off to somewhere else, the building is
  // often still open for a moment, and with a column kept free there as well, the city would end up tiny.
  const free = { w: Math.max(narrow ? 150 : 240, size.width - Math.abs(covered)), h: Math.max(110, size.height - coveredBelow) };
  const besideNames = Math.max(narrow ? 150 : 240, size.width - Math.abs(covered) - namesNext);

  const screen = { w: free.w, h: free.h, height: size.height, fieldOfView: FIELD_OF_VIEW };

  /** Moves to where all of these points, and a sign if there is one, fit in the free part of the screen. */
  const show = (points: Point[], closest: number, smooth = true, turn = controls.current?.azimuthAngle ?? 0, tilt = 0.95, width = free.w, sign?: StandingSign) => {
    const half = Math.tan((FIELD_OF_VIEW / 2) * (Math.PI / 180)) * 0.9; // 0.9 leaves a margin
    const tanX = half * (width / size.height), tanY = half * (free.h / size.height);
    const { target, distance } = sign ? frameWithSigns(points, [sign], turn, tilt, tanX, tanY) : frame(points, turn, tilt, tanX, tanY);
    look(target.x, target.y, target.z, Math.max(closest, distance), smooth, turn, tilt);
  };

  const look = (x: number, y: number, z: number, distance: number, smooth = true, turn?: number, tilt = 0.95) => {
    const c = controls.current;
    if (!c) return;
    const angle = turn ?? c.azimuthAngle;
    const flat = Math.sin(tilt) * distance;
    c.setLookAt(x + Math.sin(angle) * flat, y + Math.cos(tilt) * distance, z + Math.cos(angle) * flat, x, y, z, smooth && !reducedMotion);
  };

  const wholeCity = useMemo(() => {
    // The city with most of its shore, so it reads as an island.
    const x = plan.ground.x - 3.5, z = plan.ground.z - 3.5, w = plan.ground.w + 7, d = plan.ground.d + 7;
    return [...cornersOf(plan.buildings), { x, y: 0, z }, { x: x + w, y: 0, z }, { x, y: 0, z: z + d }, { x: x + w, y: 0, z: z + d }];
  }, [plan]);
  /** Works out how far away the whole city fits on this screen. */
  const measureHome = () => {
    const half = Math.tan((FIELD_OF_VIEW / 2) * (Math.PI / 180)) * 0.9;
    home.current = frame(wholeCity, 0.62, 0.98, half * (free.w / size.height), half * (free.h / size.height)).distance;
    controls.current!.maxDistance = home.current * 2.6;
  };
  const overview = (smooth = true) => {
    measureHome();
    show(wholeCity, 20, smooth, 0.62, 0.98);
  };

  /** In front of the open building: all its floors in the picture, seen from the side that shows most. */
  const visitOpen = (place: OpenPlace) => {
    const points = [-0.5, 0.5].flatMap((sx) => [-0.5, 0.5].flatMap((sz) => [0, place.h + (narrow ? 4.5 : 1.8)].map((y) => ({ x: place.x + sx * (place.w + 1), y, z: place.z + sz * (place.d + 1) }))));
    const self = plan.buildings.length;
    const now = controls.current?.azimuthAngle ?? 0;
    const tilt = 1.14; // lower than usual, to look into the rooms instead of onto the roof
    const { distance } = frame(points, now, tilt, 0.25, 0.25);
    let best = { turn: now, cost: Infinity };
    for (let step = 0; step < 24; step++) {
      const away = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 12);
      const turn = now + away;
      const eye = { x: place.x + Math.sin(turn) * Math.sin(tilt) * distance, y: place.h / 2 + Math.cos(tilt) * distance, z: place.z + Math.cos(turn) * Math.sin(tilt) * distance };
      const hidden = [0.15, 0.5, 0.85].reduce((sum, part) => sum + blockedBy(view, eye, { x: place.x, y: place.h * part, z: place.z }, self, height), 0);
      // From a corner you see two sides at once.
      const cost = hidden * 3 + Math.abs(away) * 0.5 + Math.abs(Math.cos(2 * turn)) * 0.9;
      if (cost < best.cost) best = { turn, cost };
    }
    // On a low screen the sign on the roof takes up a good part of the height. It keeps its size, so it's measured in pixels.
    const pixel = (2 * Math.tan((FIELD_OF_VIEW / 2) * (Math.PI / 180))) / size.height;
    show(points, 13, true, best.turn, tilt, besideNames, { x: place.x, y: place.h + 1.2, z: place.z, half: 40 * pixel, above: (place.kind === "folder" ? 62 : 46) * pixel });
  };

  /**
   * Moves towards what's under the pointer, and stops just in front of it. The controls have their own
   * zoom, but that one heads for a point that can lie under the street, and takes you through the ground.
   * `factor` is how much of the way is left: 0.5 is halfway there, 2 is twice as far.
   */
  const zoomBy = (factor: number, x = 0, y = 0) => {
    const c = controls.current;
    if (!c) return;
    showing.current = null;
    TOOLS.caster.setFromCamera(TOOLS.pointer.set(x, y), camera);
    const { ray } = TOOLS.caster;
    const eye = c.getPosition(TOOLS.eye), target = c.getTarget(TOOLS.target);
    const looking = TOOLS.looking.subVectors(target, eye);
    const distance = looking.length();
    looking.divideScalar(distance);
    const away = distanceToCity(view, ray, height);
    const point = Number.isFinite(away) ? TOOLS.point.copy(ray.direction).multiplyScalar(away).add(ray.origin) : TOOLS.point.copy(target);
    const left = factor < 1 ? Math.max(factor, Math.min(1, CLOSEST / eye.distanceTo(point))) : Math.min(factor, Math.max(1, c.maxDistance / distance));
    eye.sub(point).multiplyScalar(left).add(point);
    target.copy(looking).multiplyScalar(Math.max(c.minDistance, distance * left)).add(eye);
    void c.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, !reducedMotion);
  };
  const latestZoom = useRef(zoomBy);
  latestZoom.current = zoomBy;
  useEffect(() => {
    if (showcase) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const box = picture.getBoundingClientRect();
      // Firefox counts in lines, and pinching on a touchpad arrives as tiny steps with Ctrl held.
      const amount = e.deltaY * (e.deltaMode === 1 ? 33 : 1) * (e.ctrlKey ? 5 : 1);
      latestZoom.current(Math.exp(Math.max(-240, Math.min(240, amount)) * 0.0017), ((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    };
    picture.addEventListener("wheel", onWheel, { passive: false });
    return () => picture.removeEventListener("wheel", onWheel);
  }, [picture, showcase]);

  // The request to fly somewhere can arrive just before the news that the place opened up. Then we
  // set off for the closed building, and change course as soon as we know.
  const heading = useRef("");
  const isOpen = open ? `${open.kind}${open.index}` : "";
  useEffect(() => {
    if (open && heading.current === isOpen) visitOpen(open);
  }, [open]);

  const actions: CameraHandle = {
    overview: (smooth) => {
      showing.current = (camera) => camera.overview();
      overview(smooth);
    },
    visitBuilding: (index) => {
      showing.current = (camera) => camera.visitBuilding(index);
      heading.current = `file${index}`;
      if (open && heading.current === isOpen) return visitOpen(open);
      const { target, distance, turn, tilt } = buildingShot(plan, index, controls.current?.azimuthAngle ?? 0, screen, height);
      look(target.x, target.y, target.z, distance, true, turn, tilt);
    },
    visitDistrict: (index) => {
      showing.current = (camera) => camera.visitDistrict(index);
      heading.current = `folder${index}`;
      if (open && heading.current === isOpen) return visitOpen(open);
      show(cornersOf(plan.districts[index].buildings.map((i) => plan.buildings[i])), 18);
    },
    showStops: (stops) => {
      showing.current = (camera) => camera.showStops(stops);
      heading.current = "";
      if (!stops.length) return;
      const { target, distance, turn, tilt } = stopsShot(plan, stops, controls.current?.azimuthAngle ?? 0, screen, height);
      look(target.x, target.y, target.z, distance, true, turn, tilt);
    },
    turn: (degrees) => {
      showing.current = null;
      void controls.current?.rotate((degrees * Math.PI) / 180, 0, !reducedMotion);
    },
    // Towards the middle of the free part of the screen, not of the whole screen: a panel can cover that.
    zoom: (factor) => zoomBy(1 / factor, (-2 * shift.current.x) / size.width, (2 * shift.current.y) / size.height),
  };
  useImperativeHandle(handle, () => actions);

  useEffect(() => {
    const c = controls.current!;
    // Like a map: drag to move, right-drag to turn, scroll towards the pointer.
    c.mouseButtons.left = ACTION.SCREEN_PAN;
    c.mouseButtons.right = ACTION.ROTATE;
    c.mouseButtons.middle = ACTION.DOLLY;
    c.mouseButtons.wheel = ACTION.NONE; // see zoomBy
    c.touches.one = ACTION.TOUCH_SCREEN_PAN;
    c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    c.dollyToCursor = true;
    c.minPolarAngle = 0.05;
    c.maxPolarAngle = 1.42; // never below the ground
    c.minDistance = 5;
    c.smoothTime = 0.42;
    c.draggingSmoothTime = 0.1;
  }, []);

  // The first view of a new city, and again when the window or panels change the space on the start page.
  useEffect(() => {
    controls.current!.maxDistance = Infinity;
    actions.overview(false);
    if (startAt?.kind === "building") actions.visitBuilding(startAt.index);
    if (startAt?.kind === "district") actions.visitDistrict(startAt.index);
    if (startAt?.kind === "stops") actions.showStops(startAt.stops);
  }, [plan, showcase && size.width, showcase && size.height]);

  // A phone turned on its side, or a window that changed size: the same view again, made to fit. A view that the visitor
  // chose by hand stays as it is.
  const refit = useRef(() => {});
  refit.current = () => {
    measureHome();
    showing.current?.(actions);
  };
  const fitted = useRef(size);
  useEffect(() => {
    if (showcase || (fitted.current.width === size.width && fitted.current.height === size.height)) return;
    // Not at every step while someone drags the window's edge. The tour's card needs a moment too, to say how much it covers.
    const timer = setTimeout(() => {
      fitted.current = size;
      refit.current();
    }, 150);
    return () => clearTimeout(timer);
  }, [size.width, size.height, showcase]);

  useFrame(({ camera }, seconds) => {
    if (showcase && !reducedMotion) controls.current?.rotate(seconds * 0.035, 0, false);
    // Walls and streets are solid: when dragging or pinching would end up inside one, stay where we were.
    const c = controls.current;
    if (c?.currentAction) {
      const last = lastFree.current;
      if (camera.position.y > 1 && !insideBuilding(view, camera.position, height)) {
        const { x, y, z } = camera.position;
        const target = c.getTarget(TARGET, false);
        lastFree.current = { x, y, z, tx: target.x, ty: target.y, tz: target.z, known: true };
      } else if (last.known) void c.setLookAt(last.x, last.y, last.z, last.tx, last.ty, last.tz, false);
    } else lastFree.current.known = false;

    // Slide the picture sideways instead of resizing it, so opening a panel doesn't make the city jump.
    const ease = reducedMotion ? 1 : 1 - Math.exp(-seconds * 6);
    shift.current.x += ((covered + namesNext) / 2 - shift.current.x) * ease;
    shift.current.y += (coveredBelow / 2 - shift.current.y) * ease;
    (camera as PerspectiveCamera).setViewOffset(size.width, size.height, shift.current.x, shift.current.y, size.width, size.height);
  });

  return <CameraControls ref={controls} domElement={picture} makeDefault onControl={() => void (showing.current = null)} />;
}

/** How close to a wall or the street you can get. */
const CLOSEST = 2.4;
const TOOLS = { caster: new Raycaster(), pointer: new Vector2(), eye: new Vector3(), target: new Vector3(), looking: new Vector3(), point: new Vector3() };

export const FIELD_OF_VIEW = 38;
const TARGET = new Vector3(); // reused, because this runs on every frame
