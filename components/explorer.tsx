"use client";

// The city page: the 3D view with everything around it. It keeps track of what's selected, which
// roads to draw and whether it's night, and passes that down to the scene.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { planCity } from "../lib/city/layout.ts";
import type { Pick } from "../lib/city/picking.ts";
import { allRoads, highways, roadsBetween, roadsOfBuilding } from "../lib/city/roads.ts";
import type { SearchHit } from "../lib/search.ts";
import type { ProjectSource } from "../lib/source.ts";
import type { RepoMap } from "../lib/types.ts";
import { count, nameOfFile } from "../lib/words.ts";
import type { CameraHandle } from "./city/camera.tsx";
import { districtSigns, type Sign } from "../lib/city/signs.ts";
import { CodeViewer } from "./code-viewer.tsx";
import { Legend, type RoadLayer } from "./legend.tsx";
import { ListView } from "./list-view.tsx";
import { FilePanel, FolderPanel } from "./place-panel.tsx";
import { SearchBox } from "./search-box.tsx";
import { useMedia } from "./use-media.ts";

// The 3D code is big and needs a browser, so load it apart from the rest of the page.
const Scene = dynamic(() => import("./city/scene.tsx").then((m) => m.Scene), { ssr: false });

type Place = { kind: "building" | "district"; index: number; byClick: boolean } | null;

export function Explorer({ map, source }: { map: RepoMap; source: ProjectSource }) {
  const plan = useMemo(() => planCity(map), [map]);
  const small = useMedia("(max-width: 820px)");
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const prefersDark = useMedia("(prefers-color-scheme: dark)");

  const [place, setPlace] = useState<Place>(null);
  const [hover, setHover] = useState<{ pick: NonNullable<Pick>; x: number; y: number } | null>(null);
  const [layer, setLayer] = useState<RoadLayer>("main");
  const [nightChoice, setNightChoice] = useState<boolean | null>(null);
  const [view, setView] = useState<"city" | "list">("city");
  const [code, setCode] = useState<{ path: string; from?: number; to?: number } | null>(null);
  const [lit] = useState<string[]>([]);
  const camera = useRef<CameraHandle>(null);
  const has3D = useHas3D();

  const night = nightChoice ?? prefersDark;
  useEffect(() => {
    document.documentElement.dataset.theme = night ? "night" : "day";
    return () => { delete document.documentElement.dataset.theme; };
  }, [night]);

  const selected = place?.kind === "building" ? place.index : null;
  const litSet = useMemo(() => new Set(lit.map((path) => plan.byPath.get(path)).filter((i) => i !== undefined)), [lit, plan]);

  const roads = useMemo(() => {
    if (selected !== null) return roadsOfBuilding(plan, map.edges, plan.buildings[selected].file.path);
    if (lit.length) return roadsBetween(plan, map.edges, new Set(lit));
    if (layer === "all") return allRoads(plan, map.edges);
    return layer === "main" ? highways(plan, map.edges) : [];
  }, [plan, map, selected, lit, layer]);

  const signs = useMemo(() => {
    const list = districtSigns(plan, {});
    const tag = (index: number, kind: Sign["kind"], priority: number, detail?: string) => {
      const b = plan.buildings[index];
      list.push({ key: `b:${b.file.path}`, x: b.x, y: b.h + 1, z: b.z, text: nameOfFile(b.file.path), detail, kind, priority });
    };
    for (const index of litSet) if (index !== selected) tag(index, "building", 5000);
    if (selected !== null) tag(selected, "building", 9000);
    return list;
  }, [plan, litSet, selected]);

  const goToFile = useCallback((path: string, byClick = false) => {
    const index = plan.byPath.get(path);
    if (index === undefined) return;
    setView("city");
    setPlace({ kind: "building", index, byClick });
    camera.current?.visitBuilding(index);
  }, [plan]);

  const goToFolder = useCallback((path: string, byClick = false) => {
    const exact = plan.districts.find((d) => d.district.path === path);
    const index = exact?.index ?? plan.districts.find((d) => d.district.path.startsWith(`${path}/`) || path.startsWith(`${d.district.path}/`))?.index;
    if (index === undefined) return;
    setView("city");
    setPlace({ kind: "district", index, byClick });
    camera.current?.visitDistrict(index);
  }, [plan]);

  const onPick = useCallback((pick: Pick) => {
    setHover(null);
    if (!pick) return setPlace(null);
    setPlace({ ...pick, byClick: true });
    if (pick.kind === "building") camera.current?.visitBuilding(pick.index);
    else camera.current?.visitDistrict(pick.index);
  }, []);

  const onHover = useCallback((pick: Pick, x: number, y: number) => setHover(pick && { pick, x, y }), []);
  const onSign = useCallback((sign: Sign) => {
    const path = sign.key.slice(2);
    if (sign.key.startsWith("d:")) goToFolder(path, true);
    else goToFile(path, true);
  }, [goToFile, goToFolder]);

  const onSearch = (hit: SearchHit) => {
    if (hit.kind === "folder") goToFolder(hit.path);
    else goToFile(hit.path);
  };

  // Escape closes what's open, one thing at a time.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || code || (e.target as HTMLElement).closest("input, dialog")) return;
      setPlace(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [code]);

  const title = map.repo.owner ? `${map.repo.owner}/${map.repo.name}` : map.repo.name;
  const hovered = hover?.pick.kind === "building" ? hover.pick.index : null;
  const showList = view === "list" || has3D === false;

  return (
    <div className="explorer">
      <header className="top-bar">
        <Link href="/" className="brand" aria-label="RepoAtlas start page">
          <Mark />
          <span>RepoAtlas</span>
        </Link>
        <h1 className="repo-name" title={title}>
          {title}
        </h1>
        <SearchBox map={map} busy={false} onGo={onSearch} onAsk={() => {}} />
        <div className="top-actions">
          <button type="button" onClick={() => setNightChoice(!night)}>{night ? "Day" : "Night"}</button>
          <button type="button" onClick={() => setView(showList ? "city" : "list")} disabled={has3D === false}>{showList ? "City" : "List"}</button>
        </div>
      </header>

      {showList ? (
        <main className="list-page">
          {has3D === false && <p className="note">Your browser can&apos;t show 3D, so here is the same map as a list.</p>}
          <ListView map={map} onGo={(path) => (plan.byPath.has(path) ? goToFile(path) : goToFolder(path))} />
        </main>
      ) : (
        <main className="stage">
          <Scene
            plan={plan}
            night={night}
            lit={litSet}
            selected={selected}
            hovered={hovered}
            roads={roads}
            roadsKey={`${selected ?? ""}|${lit.join()}|${layer}`}
            signs={signs}
            covered={!small && place ? 404 : 0}
            coveredBelow={small && place ? window.innerHeight * 0.48 : 0}
            reducedMotion={reducedMotion}
            camera={camera}
            startAt={place}
            onHover={onHover}
            onPick={onPick}
            onSign={onSign}
          />
          <Legend map={map} layer={layer} onLayer={setLayer} camera={camera} />
          {hover && <Tooltip plan={plan} hover={hover} />}
          {place?.kind === "building" && (
            <FilePanel
              map={map}
              file={plan.buildings[place.index].file}
              source={source}
              focus={!place.byClick}
              onGo={goToFile}
              onGoFolder={goToFolder}
              onShowCode={(from, to) => setCode({ path: plan.buildings[place.index].file.path, from, to })}
              onClose={() => setPlace(null)}
            />
          )}
          {place?.kind === "district" && (
            <FolderPanel map={map} district={plan.districts[place.index].district} label={plan.districts[place.index].district.label} focus={!place.byClick} onGo={goToFile} onClose={() => setPlace(null)} />
          )}
        </main>
      )}
      {code && <CodeViewer source={source} {...code} onClose={() => setCode(null)} />}
    </div>
  );
}

function Tooltip({ plan, hover }: { plan: ReturnType<typeof planCity>; hover: { pick: NonNullable<Pick>; x: number; y: number } }) {
  const { pick, x, y } = hover;
  const style = { transform: `translate(${Math.min(x + 14, window.innerWidth - 260)}px, ${y + 14}px)` };
  if (pick.kind === "district") {
    const { district } = plan.districts[pick.index];
    return <div className="tooltip" style={style}><strong>{district.path === "(root)" ? "Top folder" : `${district.path}/`}</strong><span>{count(district.files, "file")}</span></div>;
  }
  const { file } = plan.buildings[pick.index];
  return (
    <div className="tooltip" style={style}>
      <strong>{nameOfFile(file.path)}</strong>
      <span>{file.lines ? count(file.lines, "line") : "media file"}{file.importedBy ? `, used by ${file.importedBy}` : ""}</span>
    </div>
  );
}

/** The app's mark: a road sign with a skyline on it. */
export function Mark() {
  return (
    <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="7" fill="var(--sign)" />
      <rect x="3.2" y="3.2" width="25.6" height="25.6" rx="5" fill="none" stroke="#fff" strokeWidth="1.4" />
      <path d="M8 24V15h4.5v9M14 24V8.500h4.500V24M20 24V12.500h4V24" fill="#fff" />
    </svg>
  );
}

/** null while checking, so the page doesn't flash the list first. */
function useHas3D(): boolean | null {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    setHas(!!canvas.getContext("webgl2"));
  }, []);
  return has;
}
