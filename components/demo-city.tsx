"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { planCity } from "../lib/city/layout.ts";
import type { Pick } from "../lib/city/picking.ts";
import { highways } from "../lib/city/roads.ts";
import { districtSigns } from "../lib/city/signs.ts";
import { canShow3D } from "../lib/city/webgl.ts";
import { OWN_REPO } from "../lib/source.ts";
import { savedNight } from "../lib/time-of-day.ts";
import type { RepoMap } from "../lib/types.ts";
import type { CameraHandle } from "./city/camera.tsx";
import { fetchSceneEarly, lazyScene } from "./city/load-scene.ts";
import { SceneGuard } from "./city/scene-guard.tsx";
import { textScale, useMedia } from "./use-media.ts";

const Scene = lazyScene();
const NOTHING = new Set<number>();

/** The app's own code as a slowly turning city. Click a building or a sign to go in. The page works the same without it. */
export function DemoCity() {
  const router = useRouter();
  const [hovered, setHovered] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [map, setMap] = useState<RepoMap | null>(null);
  const small = useMedia("(max-width: 51.25em)");
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const prefersDark = useMedia("(prefers-color-scheme: dark)");
  const [chosen] = useState(savedNight);
  const camera = useRef<CameraHandle>(null);
  useEffect(() => {
    if (!canShow3D()) return;
    fetchSceneEarly(); // while the map is on its way
    fetch("/demo-map.json").then((res) => res.json()).then(setMap, () => {});
  }, []);
  const plan = useMemo(() => map && planCity(map), [map]);
  const roads = useMemo(() => (map && plan ? highways(plan, map.edges, 12) : []), [map, plan]);
  const signs = useMemo(() => (plan ? districtSigns(plan, {}) : []), [plan]);
  if (!plan || failed) return null;
  const enter = (kind: "file" | "folder", path: string) => router.push(`/${OWN_REPO}?${kind}=${encodeURIComponent(path).replaceAll("%2F", "/")}`);
  const onPick = (pick: Pick) => {
    if (pick?.kind === "building") enter("file", plan.buildings[pick.index].file.path);
    if (pick?.kind === "district") enter("folder", plan.districts[pick.index].district.path);
  };
  return (
    <SceneGuard onFail={() => setFailed(true)}>
      <Scene
        plan={plan}
        night={chosen ?? prefersDark}
        lit={NOTHING}
        selected={null}
        hovered={hovered}
        roads={roads}
        roadsKey="demo"
        signs={signs}
        covered={small ? 0 : -480 * textScale() - 40}
        coveredBelow={small ? window.innerHeight * 0.5 : 0}
        reducedMotion={reducedMotion}
        showcase
        camera={camera}
        onHover={(pick) => setHovered(pick?.kind === "building" ? pick.index : null)}
        onPick={onPick}
        onSign={(sign) => enter("folder", sign.key.slice(2))}
        onLost={setFailed}
      />
      <p className="start-caption">This city is RepoPolis&apos;s own code. <Link href={`/${OWN_REPO}`}>Walk in</Link></p>
    </SceneGuard>
  );
}
