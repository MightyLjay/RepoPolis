"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Mark } from "../components/mark.tsx";
import type { PickedFolder } from "../lib/folder.ts";
import { cityPath, rememberFolder } from "../lib/source.ts";
import { count } from "../lib/words.ts";

/** Comes after the form, which is what the page is for. Without it, for example on a bad connection, the page works the same. */
const DemoCity = dynamic(() => import("../components/demo-city.tsx").then((city) => city.DemoCity, () => () => null), { ssr: false });

const EXAMPLES = ["sindresorhus/ky", "pallets/flask", "gin-gonic/gin"];

/** Most visitors paste a link, so the code that reads a folder comes after the page itself. */
const folderCode = () => import("../lib/folder.ts").catch(() => { throw new Error("The folder reader couldn't start. Check your connection and try again."); });
type FolderCode = Awaited<ReturnType<typeof folderCode>>;
/** Gets everything ready while someone is still choosing a folder. When it fails, opening the folder says so. */
const prepareReader = () => void folderCode().then((code) => code.prepareReader(), () => {});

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
  // Now already, so a folder also opens when the connection is gone by then.
  useEffect(() => void folderCode().catch(() => {}), []);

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

  async function openFolder(read: (code: FolderCode) => Promise<PickedFolder>) {
    setBusy("Looking through the folder…");
    setLinkError("");
    setFolderError("");
    router.prefetch("/folder");
    try {
      const code = await folderCode();
      const folder = await read(code);
      setBusy(`Reading ${count(folder.files.length, "file")}…`);
      const map = await code.mapFolder(folder, (done, of) => setBusy(`Read ${done.toLocaleString("en")} of ${count(of, "file")}…`));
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
    openFolder((code) => code.readHandle(handle));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const entry = e.dataTransfer.items[0]?.webkitGetAsEntry();
    if (!entry?.isDirectory) return setFolderError("Drop a whole folder, not a single file. If it's a zip, unzip it first.");
    openFolder((code) => code.readDropped(entry as FileSystemDirectoryEntry));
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
              if (picked.length) openFolder((code) => code.readFileList(picked));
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
