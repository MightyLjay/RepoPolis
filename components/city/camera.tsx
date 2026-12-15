"use client";

import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useImperativeHandle, useMemo, useRef, type Ref, type RefObject } from "react";
import { PerspectiveCamera, Vector3 } from "three";
import type { CityPlan } from "../../lib/city/layout.ts";
import { cornersOf, frame, type Point } from "../../lib/city/framing.ts";
import { blockedBy, insideBuilding, type HeightNow } from "../../lib/city/picking.ts";

const { ACTION } = CameraControlsImpl;

export interface CameraHandle {
  overview: (smooth?: boolean) => void;
  visitBuilding: (index: number) => void;
  visitDistrict: (index: number) => void;
  /** Moves back just far enough to see all of these buildings. */
  showBuildings: (indexes: number[]) => void;
  turn: (degrees: number) => void;
  zoom: (factor: number) => void;
}

export type StartAt = { kind: "building" | "district"; index: number } | { kind: "buildings"; indexes: number[] };

interface Props {
  plan: CityPlan;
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

export function CameraRig({ plan, handle, covered, coveredBelow, reducedMotion, showcase, home, startAt, height }: Props) {
  const controls = useRef<CameraControls>(null);
  const size = useThree((s) => s.size);
  const shift = useRef({ x: 0, y: 0 });
  const lastFree = useRef({ x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, known: false });
  const free = { w: Math.max(240, size.width - Math.abs(covered)), h: Math.max(200, size.height - coveredBelow) };

  /** Moves to where all of these points fit in the free part of the screen. */
  const show = (points: Point[], closest: number, smooth = true, turn = controls.current?.azimuthAngle ?? 0, tilt = 0.95) => {
    const half = Math.tan((FIELD_OF_VIEW / 2) * (Math.PI / 180)) * 0.9; // 0.9 leaves a margin
    const { target, distance } = frame(points, turn, tilt, half * (free.w / size.height), half * (free.h / size.height));
    look(target.x, target.y, target.z, Math.max(closest, distance), smooth, turn, tilt);
    return distance;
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
  const overview = (smooth = true) => {
    home.current = show(wholeCity, 20, smooth, 0.62, 0.98);
    controls.current!.maxDistance = home.current * 2.6;
  };

  const actions: CameraHandle = {
    overview,
    visitBuilding: (index) => {
      const b = plan.buildings[index];
      // Room around it for its sign, its neighbours and the roads leaving it.
      const around = cornersOf([{ ...b, w: b.w * 3.4, d: b.d * 3.4, h: b.h * 1.25 + 2 }]);
      const half = Math.tan((FIELD_OF_VIEW / 2) * (Math.PI / 180));
      const distance = Math.max(15, frame(around, 0.8, 0.95, half * (free.w / size.height), half * (free.h / size.height)).distance);
      const middle = { x: b.x, y: b.h * 0.5, z: b.z };
      // Walk around the building and take the side with the clearest view. Staying close to the
      // current direction wins ties, so the camera doesn't swing around for nothing.
      const now = controls.current?.azimuthAngle ?? 0;
      let best = { turn: now, tilt: 0.95, cost: Infinity };
      for (const tilt of [0.95, 0.75, 0.52]) {
        for (let step = 0; step < 12; step++) {
          const away = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 6);
          const turn = now + away;
          const eye = { x: b.x + Math.sin(turn) * Math.sin(tilt) * distance, y: middle.y + Math.cos(tilt) * distance, z: b.z + Math.cos(turn) * Math.sin(tilt) * distance };
          const cost = blockedBy(plan, eye, middle, index, height) * 3 + blockedBy(plan, eye, { ...middle, y: b.h * 0.95 }, index, height) * 4 + Math.abs(away) * 0.5 + (0.95 - tilt) * 2.5;
          if (cost < best.cost) best = { turn, tilt, cost };
        }
      }
      look(middle.x, middle.y, middle.z, distance, true, best.turn, best.tilt);
    },
    visitDistrict: (index) => {
      show(cornersOf(plan.districts[index].buildings.map((i) => plan.buildings[i])), 18);
    },
    showBuildings: (indexes) => {
      const list = indexes.map((i) => plan.buildings[i]);
      if (!list.length) return;
      // The side from which most of them can be seen, close to where the camera already is.
      const now = controls.current?.azimuthAngle ?? 0;
      const corners = cornersOf(list);
      let best = { turn: now, cost: Infinity };
      for (let step = 0; step < 12; step++) {
        const away = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 6);
        const { target, distance } = frame(corners, now + away, 0.9, 0.3, 0.3);
        const eye = { x: target.x + Math.sin(now + away) * Math.sin(0.9) * distance, y: target.y + Math.cos(0.9) * distance, z: target.z + Math.cos(now + away) * Math.sin(0.9) * distance };
        const hidden = list.reduce((sum, b) => sum + blockedBy(plan, eye, { x: b.x, y: b.h * 0.7, z: b.z }, b.index, height), 0);
        if (hidden * 2 + Math.abs(away) < best.cost) best = { turn: now + away, cost: hidden * 2 + Math.abs(away) };
      }
      show(corners, 26, true, best.turn, 0.9);
    },
    turn: (degrees) => void controls.current?.rotate((degrees * Math.PI) / 180, 0, !reducedMotion),
    zoom: (factor) => void controls.current?.dollyTo(controls.current.distance / factor, !reducedMotion),
  };
  useImperativeHandle(handle, () => actions);

  useEffect(() => {
    const c = controls.current!;
    // Like a map: drag to move, right-drag to turn, scroll towards the pointer.
    c.mouseButtons.left = ACTION.SCREEN_PAN;
    c.mouseButtons.right = ACTION.ROTATE;
    c.mouseButtons.middle = ACTION.DOLLY;
    c.touches.one = ACTION.TOUCH_SCREEN_PAN;
    c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    c.dollyToCursor = true;
    c.minPolarAngle = 0.05;
    c.maxPolarAngle = 1.42; // never below the ground
    c.minDistance = 10;
    c.smoothTime = 0.42;
    c.draggingSmoothTime = 0.1;
  }, []);

  // The first view of a new city, and again when the window or panels change the space on the start page.
  useEffect(() => {
    controls.current!.maxDistance = Infinity;
    overview(false);
    if (startAt?.kind === "building") actions.visitBuilding(startAt.index);
    if (startAt?.kind === "district") actions.visitDistrict(startAt.index);
    if (startAt?.kind === "buildings") actions.showBuildings(startAt.indexes);
  }, [plan, showcase && size.width, showcase && size.height]);

  useFrame(({ camera }, seconds) => {
    if (showcase && !reducedMotion) controls.current?.rotate(seconds * 0.035, 0, false);
    // Walls are solid: when scrolling or dragging would end up inside a building, stay where we were.
    const c = controls.current;
    if (c?.currentAction) {
      const last = lastFree.current;
      if (!insideBuilding(plan, camera.position, height)) {
        const { x, y, z } = camera.position;
        const target = c.getTarget(TARGET, false);
        lastFree.current = { x, y, z, tx: target.x, ty: target.y, tz: target.z, known: true };
      } else if (last.known) void c.setLookAt(last.x, last.y, last.z, last.tx, last.ty, last.tz, false);
    } else lastFree.current.known = false;

    // Slide the picture sideways instead of resizing it, so opening a panel doesn't make the city jump.
    const ease = reducedMotion ? 1 : 1 - Math.exp(-seconds * 6);
    shift.current.x += (covered / 2 - shift.current.x) * ease;
    shift.current.y += (coveredBelow / 2 - shift.current.y) * ease;
    (camera as PerspectiveCamera).setViewOffset(size.width, size.height, shift.current.x, shift.current.y, size.width, size.height);
  });

  return <CameraControls ref={controls} makeDefault />;
}

export const FIELD_OF_VIEW = 38;
const TARGET = new Vector3(); // reused, because this runs on every frame
