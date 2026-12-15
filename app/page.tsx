"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { mapFolder, readDropped, readFileList, readHandle, type PickedFolder } from "../lib/folder.ts";
import type { RepoMap } from "../lib/types.ts";
import { Results } from "./results.tsx";

const EXAMPLES = ["sindresorhus/ky", "pallets/flask", "gin-gonic/gin"];

// Only Chrome and Edge have this, and TypeScript doesn't know about it yet.
type FolderPicker = () => Promise<FileSystemDirectoryHandle>;
const folderPicker = () => (window as unknown as { showDirectoryPicker?: FolderPicker }).showDirectoryPicker;

async function mapGitHubRepo(url: string): Promise<RepoMap> {
  let res: Response;
  try {
    res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
  } catch {
    throw new Error("Couldn't reach RepoAtlas. Check your internet connection and try again.");
  }
  // A crashed or timed-out server answers with a web page instead of JSON.
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? "That took too long or something broke on our side. Please try again.");
  return data;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [map, setMap] = useState<RepoMap | null>(null);
  const [dragging, setDragging] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);

  // React has no prop for this one: it turns a file input into a folder input.
  useEffect(() => folderInput.current?.setAttribute("webkitdirectory", ""), []);

  async function run(message: string, work: () => Promise<RepoMap>) {
    setBusy(message);
    setError("");
    setMap(null);
    try {
      setMap(await work());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }

  function analyzeUrl(target: string) {
    if (!target.trim()) return setError("Paste a GitHub repo link first, or pick a folder.");
    run("Downloading the repo and reading every file…", () => mapGitHubRepo(target));
  }

  const analyzeFolder = (read: () => Promise<PickedFolder>) =>
    run("Reading the folder on your computer…", async () => mapFolder(await read()));

  async function pickFolder() {
    const picker = folderPicker();
    if (!picker) return folderInput.current?.click();
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await picker.call(window);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError("Your browser wouldn't open that folder. Try dragging it onto the page.");
      return; // AbortError just means they closed the window
    }
    analyzeFolder(() => readHandle(handle));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const entry = e.dataTransfer.items[0]?.webkitGetAsEntry();
    if (!entry?.isDirectory) return setError("Drop a whole folder, not a single file. If it's a zip, unzip it first.");
    analyzeFolder(() => readDropped(entry as FileSystemDirectoryEntry));
  }

  return (
    <main
      className={dragging ? "page dragging" : "page"}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <header className="hero">
        <h1>RepoAtlas</h1>
        <p>See how any code is laid out. Paste a GitHub link, or pick a folder from your computer.</p>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            analyzeUrl(url);
          }}
        >
          <input
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError("");
            }}
            placeholder="https://github.com/owner/repo"
            aria-label="GitHub repo link"
          />
          <button type="submit" disabled={!!busy}>
            {busy ? "Reading…" : "Map it"}
          </button>
        </form>
        <div className="examples">
          Try:{" "}
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="chip"
              disabled={!!busy}
              onClick={() => {
                setUrl(ex);
                analyzeUrl(ex);
              }}
            >
              {ex}
            </button>
          ))}
        </div>

        <div className="folder">
          <button type="button" disabled={!!busy} onClick={pickFolder}>
            Pick a folder
          </button>
          <span className="muted">or drag one onto this page. It&apos;s read in your browser and never uploaded.</span>
          <input
            ref={folderInput}
            type="file"
            hidden
            onChange={(e) => {
              const picked = [...(e.target.files ?? [])];
              e.target.value = ""; // so picking the same folder again still counts as a change
              if (picked.length) analyzeFolder(async () => readFileList(picked));
            }}
          />
        </div>

        <div aria-live="polite">
          {error && <p className="error">{error}</p>}
          {busy && <p className="muted">{busy}</p>}
        </div>
      </header>

      {map && <Results map={map} />}
    </main>
  );
}
