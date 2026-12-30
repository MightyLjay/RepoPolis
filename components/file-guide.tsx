"use client";

// What each file is for, one line per file. For anyone without the patience to open them one by one.
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { nameInFolder } from "../lib/city/floors.ts";
import { plainFolderName } from "../lib/city/signs.ts";
import { foldersToRead, type Purpose } from "../lib/purpose.ts";
import type { RepoFile, RepoMap } from "../lib/types.ts";
import { count } from "../lib/words.ts";
import { LongName } from "./long-name.tsx";
import { PurposeText } from "./purpose-text.tsx";

/** A project this small opens with every folder unfolded. */
const SMALL = 60;
/** In a bigger one, only the first few folders are unfolded. */
const OPEN = 2;
/** More rows than this at once would make the page slow and long. */
const ROWS = 40;

interface Props {
  map: RepoMap;
  labels: Record<string, string>;
  purposes: Map<string, Purpose>;
  /** True when the visitor asked for this part, so the page starts here. */
  start: boolean;
  /** The button that lets the AI explain the files of one folder. */
  explainFolder: (folder: string) => ReactNode;
  onGo: (path: string) => void;
}

export function FileGuide({ map, labels, purposes, start, explainFolder, onGo }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!start) return;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [start]);

  const folders = useMemo(() => foldersToRead(map), [map]);
  const byAi = useMemo(() => [...purposes.values()].some((p) => p.by === "ai"), [purposes]);

  const [typed, setTyped] = useState("");
  const wanted = useDeferredValue(typed.trim());
  const found = useMemo(() => {
    const words = wanted.toLowerCase().split(/\s+/);
    const fits = (f: RepoFile) => {
      const text = `${f.path} ${purposes.get(f.path)?.text}`.toLowerCase();
      return words.every((w) => text.includes(w));
    };
    return wanted ? folders.map(({ path, files }) => ({ path, files: files.filter(fits) })).filter((f) => f.files.length) : folders;
  }, [folders, purposes, wanted]);

  return (
    <section className="file-guide" aria-labelledby="file-guide">
      <h3 id="file-guide" ref={heading} tabIndex={-1}>What each file is for</h3>
      <p className="muted">One line per file, folder by folder. Where the author wrote it down, you read their own words. The rest is worked out from the file&apos;s name, what&apos;s inside it and what it&apos;s connected to.{byAi && " Lines marked AI are written by AI, and can be wrong."}</p>
      <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Find a file by its name or its purpose" aria-label="Find a file by its name or its purpose" />
      <p className="muted small" role="status">{wanted && (found.length ? `${count(found.reduce((sum, f) => sum + f.files.length, 0), "file")} found.` : `No file has "${wanted}" in its name or purpose.`)}</p>
      {found.map(({ path, files }, i) => (
        <Folder key={`${path}|${wanted ? "found" : ""}`} path={path} label={labels[path]} files={files} purposes={purposes} open={!!wanted || map.files.length <= SMALL || i < OPEN} explain={!wanted && explainFolder} onGo={onGo} />
      ))}
    </section>
  );
}

function Folder({ path, label, files, purposes, open: openAtFirst, explain, onGo }: { path: string; label?: string; files: RepoFile[]; open: boolean; explain: false | Props["explainFolder"] } & Pick<Props, "purposes" | "onGo">) {
  const [open, setOpen] = useState(openAtFirst);
  const [all, setAll] = useState(false);
  const shown = all ? files : files.slice(0, ROWS);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <strong>{label || plainFolderName(path)}</strong> <code>{path === "(root)" ? "top folder" : path}</code> <span className="muted">{count(files.length, "file")}</span>
      </summary>
      {open && (
        <>
          {explain && explain(path)}
          <ul>
            {shown.map((f) => (
              <li key={f.path}>
                <button type="button" className="link" onClick={() => onGo(f.path)} title={f.path}><code><LongName text={nameInFolder(f.path, path, 60)} /></code></button>
                <span><PurposeText purpose={purposes.get(f.path)} /></span>
              </li>
            ))}
          </ul>
          {files.length > shown.length && <button type="button" className="more" onClick={() => setAll(true)}>Show all {files.length.toLocaleString("en-US")}</button>}
        </>
      )}
    </details>
  );
}
