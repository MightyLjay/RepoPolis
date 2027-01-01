"use client";

// The city page: the 3D view with everything around it. It keeps track of what's selected, which
// roads to draw and whether it's night, and passes that down to the scene.
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { floorSigns, folderEntries, levelsTo, openFile, openFolder, withOpen } from "../lib/city/floors.ts";
import { answerShot } from "../lib/city/framing.ts";
import { planCity } from "../lib/city/layout.ts";
import type { Pick } from "../lib/city/picking.ts";
import { findFile, findFolder, findOpen, openFromLink, type Place } from "../lib/city/places.ts";
import { canShow3D } from "../lib/city/webgl.ts";
import { allRoads, highways, roadsBetween, roadsOfBuilding, tourRoute } from "../lib/city/roads.ts";
import { filesToExplain, nextToExplain, purposesOf, type Purpose } from "../lib/purpose.ts";
import type { SearchHit } from "../lib/search.ts";
import type { ProjectSource } from "../lib/source.ts";
import type { SharedTour } from "../lib/share.ts";
import type { RepoMap } from "../lib/types.ts";
import { howUsedShort, usageOf } from "../lib/usage.ts";
import { count, fileSize, nameOfFile, namesOfFiles } from "../lib/words.ts";
import type { CameraHandle } from "./city/camera.tsx";
import { lazyScene } from "./city/load-scene.ts";
import { SceneComing } from "./city/scene-coming.tsx";
import { SceneGuard } from "./city/scene-guard.tsx";
import { districtSigns, plainFolderName, shortPath, SIGN_ABOVE_ROOF, stopSign, type Sign } from "../lib/city/signs.ts";
import { CodeViewer } from "./code-viewer.tsx";
import { Legend, type RoadLayer } from "./legend.tsx";
import { ListView } from "./list-view.tsx";
import { Mark } from "./mark.tsx";
import { Notice } from "./notice.tsx";
import { PurposeText } from "./purpose-text.tsx";
import { FilePanel, FolderPanel } from "./place-panel.tsx";
import { SearchBox } from "./search-box.tsx";
import { AnswerPanel, WaitingPanel } from "./answer-panel.tsx";
import { fetchDiagramsEarly } from "./diagram.tsx";
import { ExplainFolder } from "./explain-folder.tsx";
import { ExplanationView } from "./explanation.tsx";
import { Permission } from "./permission.tsx";
import { ShareTour, ShareWindow } from "./share.tsx";
import { TourBar } from "./tour-bar.tsx";
import { openInAddress, useAddress, wasList, type Open } from "./use-address.ts";
import { colourPage, savedNight, saveNight } from "../lib/time-of-day.ts";
import { pieceInCaption, stopOf, type TourStop } from "../lib/tour.ts";
import { useGuide } from "./use-guide.ts";
import { textScale, useMedia } from "./use-media.ts";
import { isUnread } from "../lib/files.ts";
import { hasFirstTour } from "../lib/local-answer.ts";

/** How long the city stands before the rest of the code comes along. Its buildings grow for 2.4 seconds first. */
const LOOK_AROUND_MS = 3000;

interface Props {
  map: RepoMap;
  source: ProjectSource;
  /** The tour from a shared link. */
  shared?: SharedTour | null;
}

export function Explorer({ map, source, shared = null }: Props) {
  const plan = useMemo(() => planCity(map), [map]);
  const small = useMedia("(max-width: 51.25em)");
  // A phone on its side, or a page zoomed in to 200%: the panel goes beside the city, where there's more room.
  const low = useMedia("(max-height: 31.25em) and (min-width: 35em)");
  const sheet = small && !low;
  const [scale] = useState(textScale);
  const panelWidth = low ? Math.min(376 * scale, window.innerWidth * 0.5) : 376 * scale; // --panel in globals.css
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const prefersDark = useMedia("(prefers-color-scheme: dark)");

  // The file or folder named in the link. When it isn't on the map, a note says so.
  const [fromLink] = useState(() => (source.kind === "github" ? openFromLink(plan, openInAddress()) : null));
  const [place, setPlace] = useState<Place | null>(fromLink?.place ?? null);
  const [missing, setMissing] = useState(fromLink?.note ?? "");
  const [hover, setHover] = useState<{ pick: NonNullable<Pick>; x: number; y: number } | null>(null);
  const [layer, setLayer] = useState<RoadLayer>("main");
  const [nightChoice, setNightChoice] = useState(savedNight);
  const [view, setView] = useState<"city" | "list">(() => (wasList() ? "list" : "city"));
  /** True when the list was opened to read what each file is for. */
  const [atGuide, setAtGuide] = useState(false);
  const showListView = (guide = false) => {
    setAtGuide(guide);
    setView("list");
  };
  const [code, setCode] = useState<{ path: string; from?: number; to?: number } | null>(null);
  const guide = useGuide(map, source);
  const fromMap = useMemo(() => purposesOf(map), [map]);
  /** What each file is for. The AI's sentence takes the place of ours, once someone asked for it. */
  const purposes = useMemo(() => new Map([...fromMap, ...Object.entries(guide.purposes).map(([path, text]) => [path, { text, by: "ai" }] as [string, Purpose])]), [fromMap, guide.purposes]);
  const explainFolder = (folder: string) => {
    if (!guide.ai) return null;
    const state = Object.hasOwn(guide.folders, folder) ? guide.folders[folder] : undefined; // a folder can be called "constructor"
    const files = filesToExplain(map, folder);
    const isDone = (path: string) => Object.hasOwn(guide.purposes, path);
    return <ExplainFolder state={state} byAi={files.some((f) => isDone(f.path))} next={nextToExplain(files, isDone, state?.asked ?? [])} onExplain={() => void guide.explainFolder(folder)} />;
  };
  // A folder of pictures has nothing to tour.
  const canTour = useMemo(() => hasFirstTour(map, guide.ai), [map, guide.ai]);
  const answer = guide.answer;
  /** Which stop of the tour we're at. null means looking at all of them. It belongs to one answer only. */
  const [stopAt, setStopAt] = useState<TourStop | null>(null);
  const stop = stopOf(answer, stopAt);
  const setStop = useCallback((index: number | null) => setStopAt(index === null || !answer ? null : { answer, index }), [answer]);
  const lit = useMemo(() => answer?.stops.map((s) => s.path) ?? [], [answer]);
  const names = useMemo(() => namesOfFiles(lit, map.files), [lit, map]);
  const labels = useMemo(() => Object.fromEntries(Object.entries(guide.names?.districts ?? {}).map(([path, d]) => [path, d.name])), [guide.names]);
  const camera = useRef<CameraHandle>(null);
  const has3D = useHas3D();
  // "failed": the 3D view never started. "lost": it stopped later, which happens when a phone needs the memory.
  const [trouble, setTrouble] = useState<"failed" | "lost" | null>(null);
  const [isBuilt, setIsBuilt] = useState(false);
  const onBuilt = useCallback(() => setIsBuilt(true), []);
  const [attempt, setAttempt] = useState(0);
  const Scene = useMemo(() => lazyScene(SceneComing), [attempt]);
  const start3D = () => {
    setTrouble(null);
    setAttempt(attempt + 1);
    setView("city");
  };

  const night = nightChoice ?? prefersDark;
  useEffect(() => {
    colourPage(night);
    return () => colourPage(savedNight());
  }, [night]);

  const selected = place?.kind === "building" ? place.index : null;
  // What you click opens up into floors. A phone has room for fewer name tags.
  const most = small ? 9 : 20;
  const inside = place?.kind === "district" ? place.inside : undefined;
  const opened = useMemo(() => {
    if (!place) return null;
    return place.kind === "district" ? openFolder(plan, place.index, most, inside) : openFile(plan, place.index, most, place.line);
  }, [plan, place?.kind, place?.index, place?.line, inside, most]);
  const entries = useMemo(() => (place?.kind === "district" ? folderEntries(plan, place.index, most, inside) : []), [plan, place?.kind, place?.index, inside, most]);
  /** The folder one level up from where we are, or null at the top of the district. */
  const above = useMemo(() => {
    if (place?.kind !== "district" || !inside) return null;
    return levelsTo(plan, place.index, inside, most).filter((path) => path !== inside).pop() ?? null;
  }, [plan, place?.kind, place?.index, inside, most]);
  const inBuilding = useMemo(() => opened && new Set(opened.floors.map((f) => f.key)), [opened]);
  const [floor, setFloor] = useState<string | null>(null);
  // The floor you came for stays lit while the mouse isn't on another one: the function you searched for, or the file or
  // subfolder you just came out of.
  const [mark, setMark] = useState<string | null>(null);
  const [allFloors, setAllFloors] = useState(false);
  const cameFrom = useRef<string | null>(null);
  useEffect(() => {
    setFloor(null);
    setMark(opened?.floors.find((f) => f.key === cameFrom.current || f.key.startsWith(`${place?.line}:`))?.key ?? null);
    cameFrom.current = null;
    setAllFloors(false);
  }, [opened]);
  const litSet = useMemo(() => new Set(lit.map((path) => plan.byPath.get(path)).filter((i) => i !== undefined)), [lit, plan]);

  const roads = useMemo(() => {
    if (selected !== null) return roadsOfBuilding(withOpen(plan, opened), map.edges, plan.buildings[selected].file.path);
    if (opened) return []; // they'd hang in front of the open folder
    if (lit.length) return [...roadsBetween(plan, map.edges, new Set(lit)), ...tourRoute(plan, lit)];
    if (layer === "all") return allRoads(plan, map.edges);
    return layer === "main" ? highways(plan, map.edges) : [];
  }, [plan, map, selected, opened, lit, layer]);

  const signs = useMemo(() => {
    // The signs of the stops say enough about the district they're in. Its own sign would cover them.
    const busy = new Set([...litSet].map((i) => plan.districts[plan.buildings[i].district].district.path));
    const list = districtSigns(plan, labels).filter((s) => !busy.has(s.key.slice(2)));
    if (opened) list.push(...floorSigns(opened));
    if (opened?.kind === "folder") {
      // Its sign moves to the new roof.
      const own = list.find((s) => s.key === `d:${plan.districts[opened.index].district.path}`);
      if (own) Object.assign(own, { y: opened.h + 1.2, priority: 9500 }, inside && { text: plainFolderName(inside), detail: shortPath(inside) });
    }
    const tag = (index: number, text: string, kind: Sign["kind"], priority: number, short?: string) => {
      const b = plan.buildings[index];
      list.push({ key: `b:${b.file.path}`, x: b.x, y: b.h + SIGN_ABOVE_ROOF, z: b.z, text, short, kind, priority, on: b });
    };
    answer?.stops.forEach((s, i) => {
      const index = plan.byPath.get(s.path);
      if (index === undefined || index === selected) return;
      if (i === stop) tag(index, stopSign(i, s.title), "building", 9000);
      else tag(index, stopSign(i, s.title), "stop", 5000 - i, String(i + 1));
    });
    if (selected !== null) {
      tag(selected, nameOfFile(plan.buildings[selected].file.path), "building", 9500);
      if (opened) Object.assign(list[list.length - 1], { y: opened.h + 1.2, on: opened });
    }
    return list;
  }, [plan, labels, answer, litSet, stop, selected, opened, inside]);

  /** Waits for the next frame, so the camera already knows how much room an opening panel takes. */
  const fly = useCallback((move: (camera: CameraHandle) => void) => {
    requestAnimationFrame(() => camera.current && move(camera.current));
  }, []);

  const visit = useCallback((found: Place | null, extra: Partial<Place> = {}) => {
    if (!found) return;
    setPlace({ ...found, ...extra });
    fly((c) => (found.kind === "building" ? c.visitBuilding(found.index) : c.visitDistrict(found.index)));
  }, [fly]);
  const goToFile = useCallback((path: string, byClick = false) => visit(findFile(plan, path), { byClick }), [plan, visit]);
  const goToFolder = useCallback((path: string, byClick = false) => visit(findFolder(plan, path), { byClick }), [plan, visit]);

  /** Opens the folder that has a floor for this file. */
  const goToFolderOf = useCallback((path: string) => {
    const building = plan.byPath.get(path);
    if (building === undefined) return;
    cameFrom.current = path;
    goToFolder(levelsTo(plan, plan.buildings[building].district, path, most).pop()!);
  }, [plan, most, goToFolder]);
  const goUp = useCallback(() => {
    if (!above || !inside) return;
    cameFrom.current = inside;
    goToFolder(above);
  }, [above, inside, goToFolder]);

  /** A floor of a folder leads to its file or subfolder. A floor of a file leads to the code of that function. */
  const goToFloor = useCallback((key: string) => {
    const opens = opened?.floors.find((f) => f.key === key)?.opens;
    if (!opened || !opens) return;
    if (opens.kind === "file") goToFile(opens.path, true);
    else if (opens.kind === "folder") goToFolder(opens.path, true);
    else if (opens.kind === "code") setCode({ path: plan.buildings[opened.index].file.path, from: opens.from, to: opens.to });
    else setAllFloors(true);
  }, [opened, plan, goToFile, goToFolder]);

  /** The camera's view of all stops together. */
  const tourShot = useMemo(() => answer && answerShot(plan, answer.stops), [answer, plan]);
  const showAll = useCallback(() => {
    if (tourShot) fly((c) => (tourShot.kind === "stops" ? c.showStops(tourShot.stops) : c.overview()));
  }, [tourShot, fly]);

  const goToStop = useCallback((index: number) => {
    const building = answer && plan.byPath.get(answer.stops[index].path);
    if (building === null || building === undefined) return;
    setPlace(null);
    setStop(index);
    fly((c) => c.visitBuilding(building));
  }, [answer, plan, fly, setStop]);
  /** Closes a file or folder. With an answer behind it, the camera goes back to what that's about: all stops, or the one you were at. */
  const closePlace = useCallback(() => {
    setPlace(null);
    if (stop === null) showAll();
    else goToStop(stop);
  }, [stop, showAll, goToStop]);

  const onPick = useCallback((pick: Pick) => {
    setHover(null);
    if (!pick) return place ? closePlace() : undefined;
    if (pick.kind === "floor") return opened ? goToFloor(opened.floors[pick.index].key) : undefined;
    visit({ kind: pick.kind, index: pick.index, byClick: true });
  }, [visit, opened, goToFloor, place, closePlace]);

  const onHover = useCallback((pick: Pick, x: number, y: number) => {
    setHover(pick && { pick, x, y });
    setFloor((pick?.kind === "floor" && opened?.floors[pick.index]?.key) || null);
  }, [opened]);
  const onSign = useCallback((sign: Sign) => {
    const path = sign.key.slice(2);
    if (sign.kind === "floor") goToFloor(path);
    else if (sign.key.startsWith("d:")) goToFolder(path, true);
    else goToFile(path, true);
  }, [goToFile, goToFolder, goToFloor]);
  const onSignHover = useCallback((sign: Sign | null) => setFloor(sign?.kind === "floor" ? sign.key.slice(2) : null), []);

  // Asking something turns day into night, so the buildings that matter can light up.
  const timeBefore = useRef<{ night: boolean | null } | null>(null);
  const open = guide.asking !== null || answer !== null;
  useEffect(() => {
    if (open) {
      timeBefore.current ??= { night: nightChoice };
      setNightChoice(true);
    } else if (timeBefore.current) {
      setNightChoice(timeBefore.current.night);
      timeBefore.current = null;
    }
  }, [open]);
  /** The visitor's own click. It's remembered for the next visit, and it stays when an answer closes. */
  const chooseTime = () => {
    setNightChoice(!night);
    saveNight(!night);
    if (timeBefore.current) timeBefore.current.night = !night;
  };

  useEffect(() => {
    setStop(null);
    if (!answer) return;
    setPlace(null);
    // An answer with no stops shows the whole city. Otherwise the camera would stay at the last answer's stop.
    showAll();
  }, [answer, showAll, setStop]);

  // A question can be asked with a file open. Close it, so the panel can say that the answer is coming.
  useEffect(() => {
    if (guide.asking !== null) setPlace(null);
  }, [guide.asking]);

  /** Goes inside at a stop, to the function that its caption is about. */
  const lookInside = (path: string) => {
    const found = findFile(plan, path), caption = answer?.stops.find((s) => s.path === path)?.caption;
    visit(found, found && caption ? { line: pieceInCaption(caption, plan.buildings[found.index].file)?.line } : {});
  };
  /** Also with Escape or Back. The panel is about all stops again, so the camera shows all of them. */
  const finishTour = useCallback(() => {
    setStop(null);
    showAll();
  }, [setStop, showAll]);

  // A shared link opens with its tour.
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (shared?.answer) guide.show(shared.answer, shared.note);
    else if (shared) setNotice(shared.note);
  }, [shared]);
  useEffect(() => {
    if (map.repo.unsure) setNotice(`This is one exact version of the code, ${map.repo.commit?.slice(0, 7)}. It may come from someone's own copy of this project.`);
  }, [map]);
  const [sharing, setSharing] = useState(false);

  const onSearch = (hit: SearchHit) => {
    if (hit.kind === "folder") goToFolder(hit.path);
    else visit(findFile(plan, hit.path), { line: hit.line });
  };

  // Back, Forward, reload and copied links.
  const touring = answer !== null && stop !== null;
  const [tourCovers, setTourCovers] = useState(190);
  const [noticeCovers, setNoticeCovers] = useState(0);
  const openNow: Open = place
    ? place.kind === "building" ? `file:${plan.buildings[place.index].file.path}` : `folder:${inside ?? plan.districts[place.index].district.path}`
    : touring ? "tour" : open ? "answer" : "";
  const last = useRef({ answer, note: "", stop: 0 });
  if (answer) last.current = { answer, note: guide.note, stop: stop ?? (last.current.answer === answer ? last.current.stop : 0) };
  useAddress({ open: openNow, list: view === "list" }, ({ open: wanted, list }) => {
    setView(list ? "list" : "city");
    if (wanted.includes(":")) return visit(findOpen(plan, wanted));
    setPlace(null);
    if (wanted === "") {
      setStop(null);
      guide.close();
    } else if (!answer) {
      if (last.current.answer) guide.show(last.current.answer, last.current.note);
    } else if (wanted === "tour") {
      if (place || stop === null) goToStop(last.current.stop);
    } else if (place || stop !== null) finishTour();
  }, source.kind === "github");

  // Closing a panel also removes the button that had the keyboard focus, and Tab would start again at
  // the top of the page. So the focus goes back to what opened it, or else to the city.
  const main = useRef<HTMLElement>(null);
  const opener = useRef<Element | null>(null);
  const layers = (open ? 1 : 0) + (touring ? 1 : 0) + (place ? 1 : 0);
  const layersBefore = useRef(layers);
  useLayoutEffect(() => {
    if (layers && !layersBefore.current) opener.current = document.activeElement;
  }, [layers]);
  useEffect(() => {
    const closed = layers < layersBefore.current;
    layersBefore.current = layers;
    if (!closed || document.activeElement !== document.body) return;
    const heading = main.current?.querySelector<HTMLElement>(".panel h2");
    const back = opener.current !== document.body && opener.current?.isConnected ? (opener.current as HTMLElement) : null;
    (heading ?? back ?? main.current)?.focus({ preventScroll: true });
  }, [layers]);

  // Going between the city and the list takes away what had the focus too.
  const viewBefore = useRef(view);
  useEffect(() => {
    if (viewBefore.current !== view && document.activeElement === document.body) main.current?.focus({ preventScroll: true });
    viewBefore.current = view;
  }, [view]);

  // Escape closes what's open, one thing at a time.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || code || (e.target as HTMLElement).closest("input:not([type=radio]), dialog")) return;
      if (above) goUp();
      else if (place) closePlace();
      else if (stop !== null) finishTour();
      else guide.close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [code, place, above, goUp, closePlace, stop, guide, finishTour]);

  const title = map.repo.owner ? `${map.repo.owner}/${map.repo.name}` : map.repo.name;
  const hovered = hover?.pick.kind === "building" ? hover.pick.index : null;
  const showList = view === "list" || has3D === false || trouble === "failed";
  // Most people take the tour next. On a slow phone it takes a while to build the city, and that goes first.
  const isThere = isBuilt || showList;
  useEffect(() => {
    if (!canTour || !isThere) return;
    let gone = false;
    const fetchNow = () => { if (!gone) void fetchDiagramsEarly(); };
    const later = setTimeout(() => void ("requestIdleCallback" in window ? requestIdleCallback(fetchNow) : fetchNow()), LOOK_AROUND_MS); // Safari doesn't tell when it's idle
    return () => {
      gone = true;
      clearTimeout(later);
    };
  }, [canTour, isThere]);
  // On a phone the caption bar replaces the panel during a tour, or there'd be no city left to see.
  const answerPanel = !place && open && !(sheet && touring);
  const panelOpen = !!place || answerPanel;
  // The camera buttons stand beside the panel. On a low screen they take up that whole side, so the city makes room for them.
  const besidePanel = low && (!touring || place) ? 66 : 28;
  // How far their left side is from the right of the screen. 0 when they're hidden, or somewhere else during a tour.
  const cameraButtons = (touring && !place) || (sheet && panelOpen) ? 0 : panelOpen ? panelWidth + (low ? 60 : 72) : 58;
  const toKnow = (onCover?: (pixels: number) => void) => (notice || missing) && (
    <Notice text={[missing, notice].filter(Boolean).join(" ")} onClose={() => { setNotice(""); setMissing(""); }} onCover={onCover} />
  );

  return (
    <div className="explorer">
      <header className="top-bar">
        <Link href="/" className="brand" aria-label="RepoPolis start page">
          <Mark />
          <span>RepoPolis</span>
        </Link>
        <h1 className="repo-name" title={title}>
          {title}
        </h1>
        <SearchBox map={map} onGo={onSearch} onAsk={guide.ask} onTour={canTour ? guide.firstTour : undefined} />
        <div className="top-actions">
          {source.kind === "github" && <button type="button" onClick={() => setSharing(true)}>Share</button>}
          <button type="button" onClick={chooseTime}>{night ? "Day" : "Night"}</button>
          <button type="button" onClick={() => (showList ? start3D() : showListView())} disabled={has3D === false}>{showList ? "City" : "List"}</button>
        </div>
      </header>

      <main ref={main} tabIndex={-1} className={trouble === "lost" && !showList ? "stage stopped" : "stage"}>
        {showList ? (
          // The tour's card lies over the bottom of the list, so the last rows need room to scroll clear of it.
          <div className="list-page" style={touring && !place ? { paddingBottom: tourCovers + 24, scrollPaddingBottom: tourCovers + 12 } : undefined}>
            {toKnow()}
            {has3D === false && <p className="note">Your browser can&apos;t show 3D, so here is the same map as a list.</p>}
            {trouble === "failed" && <p className="note">The 3D view couldn&apos;t start, so here is the same map as a list. Press &quot;City&quot; to try again.</p>}
            <ListView map={map} labels={labels} purposes={purposes} atGuide={atGuide} explainFolder={explainFolder} onGo={(path) => (plan.byPath.has(path) ? goToFile(path) : goToFolder(path))} />
          </div>
        ) : (
          <>
            <SceneGuard key={attempt} onFail={() => setTrouble("failed")}>
              <Scene
                plan={plan}
                night={night}
                lit={litSet}
                selected={selected}
                hovered={hovered}
                open={opened}
                litFloor={floor ?? mark}
                roads={roads}
                roadsKey={`${place ? `${place.kind}${place.index}` : ""}@${opened?.h ?? ""}|${lit.join()}|${layer}`}
                signs={signs}
                covered={!sheet && panelOpen ? panelWidth + besidePanel : 0}
                cameraButtons={cameraButtons}
                coveredBelow={sheet && panelOpen ? window.innerHeight * 0.48 : touring && !place ? tourCovers : 0}
                coveredAbove={noticeCovers}
                reducedMotion={reducedMotion}
                paused={!!code || sharing || !!guide.permission}
                camera={camera}
                startAt={place ?? (stop !== null && answer ? findFile(plan, answer.stops[stop].path) : null) ?? (tourShot?.kind === "stops" ? tourShot : null)}
                onHover={onHover}
                onPick={onPick}
                onSign={onSign}
                onSignHover={onSignHover}
                onLost={(lost) => setTrouble(lost ? "lost" : null)}
                onBuilt={onBuilt}
              />
            </SceneGuard>
            <Legend map={map} layer={layer} onLayer={setLayer} camera={camera} quiet={open} />
            {hover && hover.pick.kind !== "floor" && <Tooltip map={map} plan={plan} hover={hover} purposes={purposes} />}
            <div className="over-city">
              {/* On a phone the note would lie on top of the building you walk to, so it waits until the tour is over. */}
              {!touring && toKnow(setNoticeCovers)}
              {trouble === "lost" && (
                <div className="notice" role="alert">
                  <p>The 3D view stopped, most likely because the graphics card ran out of room.</p>
                  <button type="button" className="primary" onClick={() => start3D()}>Start it again</button>
                  <button type="button" onClick={() => showListView()}>Show the list</button>
                </div>
              )}
              {!open && !place && (
                <div className="city-start">
                  {canTour && <button type="button" className="primary" onClick={guide.firstTour}>Take a first tour</button>}
                  <button type="button" onClick={() => showListView(true)}>What is each file for?</button>
                </div>
              )}
            </div>
          </>
        )}
        {place?.kind === "building" && (
          <FilePanel
            map={map}
            file={plan.buildings[place.index].file}
            purpose={purposes.get(plan.buildings[place.index].file.path)!}
            source={source}
            focus={!place.byClick}
            explanation={guide.ai && !isUnread(plan.buildings[place.index].file) ? <ExplanationView state={guide.explained[plan.buildings[place.index].file.path]} onExplain={() => guide.explain(plan.buildings[place.index].file.path)} /> : null}
            onGo={goToFile}
            onGoFolder={goToFolder}
            onOpenFolder={() => goToFolderOf(plan.buildings[place.index].file.path)}
            floor={floor}
            mark={mark}
            onFloor={setFloor}
            inBuilding={inBuilding}
            allFloors={allFloors}
            onShowCode={(from, to) => setCode({ path: plan.buildings[place.index].file.path, from, to })}
            onClose={closePlace}
          />
        )}
        {place?.kind === "district" && (
          <FolderPanel
            path={inside ?? plan.districts[place.index].district.path}
            entries={entries}
            purposes={purposes}
            label={inside ? "" : labels[plan.districts[place.index].district.path] ?? ""}
            summary={inside ? "" : guide.names?.districts[plan.districts[place.index].district.path]?.about}
            explain={explainFolder(inside ?? plan.districts[place.index].district.path)}
            above={above}
            onUp={goUp}
            focus={!place.byClick}
            floor={floor}
            mark={mark}
            onFloor={setFloor}
            inBuilding={inBuilding}
            allFloors={allFloors}
            onGo={goToFile}
            onGoFolder={goToFolder}
            onClose={closePlace}
          />
        )}
        {answerPanel && guide.asking !== null && <WaitingPanel question={guide.asking} onClose={guide.close} />}
        {answerPanel && answer && (
          <AnswerPanel
            answer={answer}
            names={names}
            note={guide.note}
            night={night}
            stop={stop}
            onStop={goToStop}
            onGo={goToFile}
            onClose={guide.close}
            onUseAi={guide.declined ? guide.askWithAi : undefined}
            actions={source.kind === "github" && map.repo.commit ? <ShareTour map={map} answer={answer} /> : undefined}
          />
        )}
        {touring && !place && <TourBar stops={answer.stops} names={names} current={stop} onStop={goToStop} onFinish={finishTour} onOpenFile={lookInside} onCover={setTourCovers} />}
      </main>
      {sharing && <ShareWindow map={map} onClose={() => setSharing(false)} />}
      {guide.permission && <Permission folder={map.repo.name} onChoice={guide.permission} />}
      {code && <CodeViewer source={source} {...code} onClose={() => setCode(null)} />}
    </div>
  );
}

function Tooltip({ map, plan, hover, purposes }: { map: RepoMap; plan: ReturnType<typeof planCity>; hover: { pick: NonNullable<Pick>; x: number; y: number }; purposes: Map<string, Purpose> }) {
  const { pick, x, y } = hover;
  const style = { transform: `translate(${Math.min(x + 14, window.innerWidth - 300 * textScale())}px, ${Math.min(y + 14, window.innerHeight - 130 * textScale())}px)` };
  if (pick.kind === "district") {
    const { district } = plan.districts[pick.index];
    return <div className="tooltip" style={style}><strong>{district.path === "(root)" ? "Top folder" : `${district.path}/`}</strong><span>{count(district.files, "file")}</span></div>;
  }
  const { file } = plan.buildings[pick.index];
  return (
    <div className="tooltip" style={style}>
      <strong>{nameOfFile(file.path)}</strong>
      <span className="tooltip-purpose"><PurposeText purpose={purposes.get(file.path)} /></span>
      <span>{isUnread(file) ? fileSize(file.bytes) : count(file.lines, "line")}{usageOf(map).has(file.path) ? `, ${howUsedShort(usageOf(map).get(file.path))}` : ""}</span>
    </div>
  );
}

/** null while checking, so the page doesn't flash the list first. */
function useHas3D(): boolean | null {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => setHas(canShow3D()), []);
  return has;
}
