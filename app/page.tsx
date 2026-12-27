"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { districtSigns } from "../lib/city/signs.ts";
import type { CameraHandle } from "../components/city/camera.tsx";
import { Mark } from "../components/explorer.tsx";
import { useMedia } from "../components/use-media.ts";
import { planCity } from "../lib/city/layout.ts";
import { highways } from "../lib/city/roads.ts";
import { canShow3D } from "../lib/city/webgl.ts";
import { lazyScene } from "../components/city/load-scene.ts";
import { SceneGuard } from "../components/city/scene-guard.tsx";
import type { Pick } from "../lib/city/picking.ts";
import { mapFolder, prepareReader, readDropped, readFileList, readHandle, type PickedFolder } from "../lib/folder.ts";
import { OWN_REPO, cityPath, rememberFolder } from "../lib/source.ts";
import { savedNight } from "../lib/time-of-day.ts";
import type { RepoMap } from "../lib/types.ts";
import { count } from "../lib/words.ts";

const Scene = lazyScene();

const EXAMPLES = ["sindresorhus/ky", "pallets/flask", "gin-gonic/gin"];

// Only Chrome and Edge have this, and TypeScript doesn't know about it yet.
type FolderPicker = () => Promise<FileSystemDirectoryHandle>;
const folderPicker = () => (window as unknown as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker;

export default function Home() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  /** What's happening with the folder, or "" when nothing is. */
  const [busy, setBusy] = useState("");
  // Each error stands under what it's about.
  const [linkError, setLinkError] = useState("");
  const [folderError, setFolderError] = useState("");
  const [dragging, setDragging] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);

  // React has no prop for this one: it turns a file input into a folder input.
  useEffect(() => folderInput.current?.setAttribute("webkitdirectory", ""), []);

  function openRepo(link: string) {
    setFolderError("");
    if (!link.trim()) return setLinkError("Paste a GitHub link first, or pick a folder.");
    try {
      const page = cityPath(link);
      // Without this, the browser would replace our page by its own message about the connection.
      if (!navigator.onLine) throw new Error("You're offline. Connect to the internet and try again. You can still look around in this city.");
      router.push(page);
    } catch (err) {
      setLinkError((err as Error).message);
    }
  }

  async function openFolder(read: () => Promise<PickedFolder>) {
    setBusy("Looking through the folder…");
    setLinkError("");
    setFolderError("");
    router.prefetch("/folder");
    try {
      const folder = await read();
      setBusy(`Reading ${count(folder.files.length, "file")}…`);
      const map = await mapFolder(folder, (done, of) => setBusy(`Read ${done.toLocaleString("en")} of ${count(of, "file")}…`));
      setBusy("Opening the city…");
      rememberFolder(map, folder.files);
      router.push("/folder");
    } catch (err) {
      setFolderError((err as Error).message);
      setBusy("");
    }
  }

  async function pickFolder() {
    prepareReader();
    const picker = folderPicker();
    if (!picker) return folderInput.current?.click();
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await picker.call(window);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setFolderError("Your browser wouldn't open that folder. Try dragging it onto the page.");
      return; // AbortError just means they closed the window
    }
    openFolder(() => readHandle(handle));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const entry = e.dataTransfer.items[0]?.webkitGetAsEntry();
    if (!entry?.isDirectory) return setFolderError("Drop a whole folder, not a single file. If it's a zip, unzip it first.");
    openFolder(() => readDropped(entry as FileSystemDirectoryEntry));
  }

  return (
    <main
      className={dragging ? "start dragging" : "start"}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
        if (!busy) prepareReader();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="start-card">
        <p className="brand"><Mark /> <span>RepoPolis</span></p>
        <h1>See any codebase as a city</h1>
        <p className="start-lead">Every file is a building and every import is a road. Walk around, ask how something works, and watch the right windows light up.</p>
        <form
          className="start-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            openRepo(url);
          }}
        >
          <label htmlFor="repo">GitHub link</label>
          <div>
            <input
              id="repo"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setLinkError("");
              }}
              placeholder="github.com/owner/repo"
              autoComplete="off"
              spellCheck={false}
              aria-describedby={linkError ? "start-error" : undefined}
              aria-invalid={!!linkError}
            />
            <button type="submit" className="primary" disabled={!!busy}>Build the city</button>
          </div>
          <p id="start-error" className="error" role="alert">{linkError}</p>
        </form>
        <p className="start-examples">
          Or try{" "}
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="link" disabled={!!busy} onClick={() => openRepo(example)}>{example}</button>
          ))}
        </p>
        <div className="start-folder">
          <button type="button" disabled={!!busy} onClick={pickFolder}>{busy || "Pick a folder"}</button>
          <p>Or drop one anywhere on this page. It&apos;s read in your browser and never uploaded.</p>
          <input
            ref={folderInput}
            type="file"
            hidden
            onChange={(e) => {
              const picked = [...(e.target.files ?? [])];
              e.target.value = ""; // so picking the same folder again still counts as a change
              if (picked.length) openFolder(async () => readFileList(picked));
            }}
          />
        </div>
        <p id="folder-error" className="error" role="alert">{folderError}</p>
      </div>
      {/* After the form, so the Tab key and screen readers get to the form first. It's drawn behind it. */}
      <DemoCity />
    </main>
  );
}

const NOTHING = new Set<number>();

/** The app's own code as a slowly turning city. Click a building or a sign to go in. The page works the same without it. */
function DemoCity() {
  const router = useRouter();
  const [hovered, setHovered] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [map, setMap] = useState<RepoMap | null>(null);
  const small = useMedia("(max-width: 820px)");
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const prefersDark = useMedia("(prefers-color-scheme: dark)");
  const [chosen] = useState(savedNight);
  const camera = useRef<CameraHandle>(null);
  useEffect(() => {
    if (!canShow3D()) return;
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
        covered={small ? 0 : -520}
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
