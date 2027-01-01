"use client";

// The panel that opens when you click something in the city: a building (file) or a district (folder).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { colorOf, languageName } from "../lib/city/colors.ts";
import type { FolderEntry } from "../lib/city/floors.ts";
import { plainFolderName } from "../lib/city/signs.ts";
import { isUnread, mediaKind } from "../lib/files.ts";
import type { Purpose } from "../lib/purpose.ts";
import { knowsUsers } from "../lib/reading.ts";
import { rawFileUrl, type ProjectSource } from "../lib/source.ts";
import type { CodeSymbol, Edge, RepoFile, RepoMap } from "../lib/types.ts";
import { howUsed, usageOf } from "../lib/usage.ts";
import { count, fileSize, nameOfFile } from "../lib/words.ts";
import { LongName } from "./long-name.tsx";
import { PurposeText } from "./purpose-text.tsx";

interface PanelProps {
  title: string;
  subtitle?: string;
  color?: string;
  /** The title is something a visitor typed. It can be long, so it starts with three lines. */
  isQuestion?: boolean;
  /** Move keyboard focus here, for people who arrived through search or a link instead of a click. */
  focus: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function Panel({ title, subtitle, color, isQuestion, focus, onClose, children }: PanelProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [isCut, setIsCut] = useState(false);
  const [showWhole, setShowWhole] = useState(false);
  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus, title, subtitle]);
  // How many lines a question takes depends on the width, which changes when someone turns their phone.
  useEffect(() => {
    if (!isQuestion || showWhole) return;
    const it = heading.current!;
    const watch = new ResizeObserver(() => setIsCut(it.scrollHeight > it.clientHeight + 1));
    watch.observe(it);
    return () => watch.disconnect();
  }, [isQuestion, showWhole]);
  return (
    <aside className="panel" aria-label={title}>
      <header className="panel-head">
        <div>
          <h2 ref={heading} tabIndex={-1} className={isQuestion && !showWhole ? "three-lines" : undefined}>
            {color && <span className="swatch" style={{ background: color }} aria-hidden />}
            <LongName text={title} />
          </h2>
          {isCut && <button type="button" className="link whole" onClick={() => setShowWhole(!showWhole)}>{showWhole ? "Show less" : "Show the whole question"}</button>}
          {subtitle && <p className="path"><LongName text={subtitle} /></p>}
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
      </header>
      {/* The key gives every place a body of its own, so a new one starts at the top. */}
      <div className="panel-body" key={`${title}|${subtitle}`}>{children}</div>
    </aside>
  );
}

/** Lets the list in the panel and the floors in the city point at each other. */
interface FloorLink {
  /** The floor the mouse is on, in the city or in the list. */
  floor: string | null;
  /** The floor someone came for, such as the function they searched for. It's lit while the mouse isn't on another one. */
  mark: string | null;
  onFloor: (key: string | null) => void;
  /** The floors the building has room for. The list starts with the same ones. */
  inBuilding: Set<string> | null;
  /** Someone clicked the "and 80 more" floor. */
  allFloors: boolean;
}

interface FileProps extends FloorLink {
  map: RepoMap;
  file: RepoFile;
  purpose: Purpose;
  source: ProjectSource;
  focus: boolean;
  /** The AI explanation, when there is one. */
  explanation?: ReactNode;
  onGo: (path: string) => void;
  onGoFolder: (path: string) => void;
  /** Back to the folder this file is a floor of. */
  onOpenFolder: () => void;
  onShowCode: (from?: number, to?: number) => void;
  onClose: () => void;
}

export function FilePanel({ map, file, purpose, source, focus, explanation, floor, mark, onFloor, inBuilding, allFloors, onGo, onGoFolder, onOpenFolder, onShowCode, onClose }: FileProps) {
  const { uses, linksTo, asks, usedBy, linkedFrom, askedBy } = useMemo(() => {
    const from = map.edges.filter((e) => e.from === file.path), to = map.edges.filter((e) => e.to === file.path);
    const isLink = (e: Edge) => e.type === "link" && !e.asks, isUse = (e: Edge) => e.type !== "link", isAsk = (e: Edge) => !!e.asks;
    return { uses: from.filter(isUse), linksTo: from.filter(isLink), asks: from.filter(isAsk), usedBy: to.filter(isUse), linkedFrom: to.filter(isLink), askedBy: to.filter(isAsk) };
  }, [map, file]);
  const media = mediaKind(file.path);
  const found = file.symbols?.find((s) => keyOf(s) === mark);

  return (
    <Panel title={nameOfFile(file.path)} subtitle={file.path} color={colorOf(file.language)} focus={focus} onClose={onClose}>
      <div>
        <p className="lead purpose">{purpose.text}</p>
        <p className="muted small">{purpose.by === "ai" ? "Written by AI. It can be wrong." : purpose.by === "author" ? "In the author's own words, from the file itself." : "Worked out from its name, what's inside and what it's connected to."}</p>
      </div>
      <p>
        {file.unread && !media ? `${file.language === "document" ? "Document" : `${languageName(file.language)} file`}, ${fileSize(file.bytes)}. A page links to it, so it's on the map, but RepoPolis doesn't read it.`
          : media ? `${languageName(file.language).replace(/s$/, "")} file, ${fileSize(file.bytes)}.` : `${languageName(file.language)}, ${count(file.lines, "line")}.`}{" "}
        {howUsed(usageOf(map).get(file.path)) || (knowsUsers(file) ? "No other file in this project uses it directly." : file.language !== "markdown" && "RepoPolis doesn't read this kind of file, so it can't tell what uses it.")}
      </p>
      {explanation}
      {media === "image" && source.kind === "github" && map.repo.owner && (
        // Straight from GitHub, as it is in the repo. next/image would send every picture through the host's
        // image service, which has a small free allowance.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="preview" src={rawFileUrl(map.repo, file.path)} alt={`Preview of ${nameOfFile(file.path)}`} loading="lazy" />
      )}
      <div className="panel-actions">
        {!isUnread(file) && (
          <button type="button" onClick={() => (found ? onShowCode(...linesOf(found)) : onShowCode())}>
            Show code
          </button>
        )}
        <button type="button" onClick={onOpenFolder}>
          Open its folder
        </button>
        {!media && map.repo.owner && (
            <a className="button" href={`https://github.com/${map.repo.owner}/${map.repo.name}/blob/${map.repo.commit ?? map.repo.ref}/${file.path.split("/").map(encodeURIComponent).join("/")}`} target="_blank" rel="noreferrer">
              Open on GitHub
            </a>
        )}
      </div>

      <Floors file={file} floor={floor} mark={mark} onFloor={onFloor} inBuilding={inBuilding} allFloors={allFloors} onShowCode={onShowCode} />
      <Roads title="Uses" roads={uses} end="to" onGo={onGo} onGoFolder={onGoFolder} />
      <Roads title="Links to" roads={linksTo} end="to" onGo={onGo} onGoFolder={onGoFolder} />
      <Roads title="Asks the server at" roads={asks} end="to" onGo={onGo} onGoFolder={onGoFolder} />
      <Roads title="Used by" roads={usedBy} end="from" onGo={onGo} onGoFolder={onGoFolder} />
      <Roads title="Linked from" roads={linkedFrom} end="from" onGo={onGo} onGoFolder={onGoFolder} />
      <Roads title="Asked by" roads={askedBy} end="from" onGo={onGo} onGoFolder={onGoFolder} />
      {file.external.length > 0 && (
        <section>
          <h3>Outside packages</h3>
          <p className="tags">{file.external.map((name) => <code key={name}>{name}</code>)}</p>
        </section>
      )}
      {file.broken && (
        <section>
          <h3>Broken links</h3>
          <p className="muted">This file points to {file.broken.length === 1 ? "a file that isn't" : "files that aren't"} in the project.</p>
          <p className="tags">{file.broken.map((url) => <code key={url}>{url}</code>)}</p>
        </section>
      )}
    </Panel>
  );
}

const KIND_NAMES: Record<CodeSymbol["kind"], string> = { function: "function", class: "class", method: "method", type: "type", part: "page part" };
const keyOf = (s: CodeSymbol) => `${s.line}:${s.name}`;
const linesOf = (s: CodeSymbol) => [s.line, s.line + s.lines - 1] as const;
/** The functions inside a file, drawn as the floors of its building. */
function Floors({ file, floor, mark, onFloor, inBuilding, allFloors, onShowCode }: FloorLink & { file: RepoFile; onShowCode: FileProps["onShowCode"] }) {
  const [all, setAll] = useState(false);
  useEffect(() => setAll(allFloors), [file, allFloors]);
  if (file.parsedBy === "none") return null;
  if (!file.symbols) return <p className="note">We can&apos;t list the functions in {languageName(file.language)} files yet, so this building has no floors.</p>;
  if (!file.symbols.length) return null;

  const shown = all || !inBuilding ? file.symbols : file.symbols.filter((s) => inBuilding.has(keyOf(s)));
  const most = file.symbols.length > shown.length ? " These are the longest ones." : "";
  return (
    <section>
      <h3>Floors</h3>
      <p className="muted">{file.symbols.length === 1 ? "One piece inside this file. Click it to see its code." : `${count(file.symbols.length, "piece")} inside this file, in order. Wider means longer.${most} Click one to see its code.`}</p>
      <FloorList
        floors={shown.map((s) => ({ key: keyOf(s), name: s.name, detail: `${KIND_NAMES[s.kind]}, ${count(s.lines, "line")}`, lines: s.lines, inner: !!s.in, onClick: () => onShowCode(...linesOf(s)) }))}
        floor={floor}
        mark={mark}
        onFloor={onFloor}
      />
      {file.symbols.length > shown.length && (
        <button type="button" className="more" onClick={() => setAll(true)}>
          Show all {file.symbols.length}
        </button>
      )}
    </section>
  );
}

interface ListedFloor {
  key: string;
  name: string;
  detail: string;
  lines: number;
  /** What it's for, in one line. */
  about?: Purpose;
  color?: string;
  inner?: boolean;
  onClick: () => void;
}

function FloorList({ floors, floor, mark, onFloor }: Pick<FloorLink, "floor" | "mark" | "onFloor"> & { floors: ListedFloor[] }) {
  const longest = floors.reduce((most, f) => Math.max(most, f.lines), 1);
  const list = useRef<HTMLOListElement>(null);
  // The up and down keys walk through the building, wherever you are on the page. They move the focus
  // in this list and the city lights up the same floor, so Enter and screen readers work as usual.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.target as HTMLElement).closest("input, textarea, dialog")) return;
      const rows = [...list.current!.querySelectorAll<HTMLElement>("li button")];
      const focused = rows.indexOf(document.activeElement as HTMLElement);
      const from = focused >= 0 ? focused : rows.findIndex((row) => row.parentElement!.dataset.on);
      e.preventDefault();
      rows[from < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, from + step))]?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // A floor marked in the city may be out of sight here. Not while the mouse is in the list: it would run away.
  // Back to the marked floor doesn't scroll: someone may have just left the list to read on below it.
  const show = (key: string | null) => {
    if (key && !list.current!.matches(":hover")) list.current!.querySelector("[data-on]")?.scrollIntoView({ block: "nearest" });
  };
  useEffect(() => show(floor), [floor]);
  useEffect(() => show(mark), [mark]);
  return (
    <ol className="floors" ref={list} onPointerLeave={() => onFloor(null)}>
      {floors.map((f) => (
        <li key={f.key} className={f.inner ? "floor inner" : "floor"} data-on={f.key === (floor ?? mark) || undefined}>
          <button type="button" onClick={f.onClick} onPointerEnter={() => onFloor(f.key)} onFocus={() => onFloor(f.key)} style={{ ["--long" as string]: `${Math.max(6, (100 * f.lines) / longest)}%` }}>
            <code>
              {f.color && <span className="swatch" style={{ background: f.color }} aria-hidden />}
              <LongName text={f.name} />
            </code>
            <span className="muted">{f.detail}</span>
            {f.about && <span className="floor-about"><PurposeText purpose={f.about} /></span>}
          </button>
        </li>
      ))}
    </ol>
  );
}

const ROADS_SHOWN = 8;

function Roads({ title, roads, end, onGo, onGoFolder }: { title: string; roads: Edge[]; end: "from" | "to"; onGo: (path: string) => void; onGoFolder: (path: string) => void }) {
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [roads]);
  if (!roads.length) return null;
  const shown = all ? roads : roads.slice(0, ROADS_SHOWN);
  const guessed = roads.some((r) => r.estimated);
  return (
    <section>
      <h3>
        {title} <span className="muted">{roads.length}</span>
      </h3>
      <ul className="roads">
        {shown.map((road) => {
          const path = road[end];
          const isFolder = end === "to" && road.kind === "folder";
          return (
            <li key={path}>
              <button type="button" className={`road road-${road.type}${road.estimated ? " estimated" : ""}`} onClick={() => (isFolder ? onGoFolder(path) : onGo(path))}>
                <span className="road-line" aria-hidden />
                <span className="road-name"><LongName text={isFolder ? `${path}/` : nameOfFile(path)} /></span>
                <span className="path">{isFolder ? "folder" : path}</span>
                {road.estimated && <span className="visually-hidden">, estimated</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {roads.length > shown.length && (
        <button type="button" className="more" onClick={() => setAll(true)}>
          Show all {roads.length}
        </button>
      )}
      {guessed && <p className="muted small">Dashed ones are estimates, found by matching names in the text.</p>}
    </section>
  );
}

interface FolderProps extends FloorLink {
  path: string;
  /** Everything that has a floor, also when there are more than fit in the building. */
  entries: FolderEntry[];
  purposes: Map<string, Purpose>;
  /** The button that lets the AI explain every file here, when there is an AI. */
  explain?: ReactNode;
  /** The folder above this one, when we're inside a subfolder. */
  above: string | null;
  onUp: () => void;
  label: string;
  summary?: string;
  focus: boolean;
  onGo: (path: string) => void;
  onGoFolder: (path: string) => void;
  onClose: () => void;
}

export function FolderPanel({ path, entries, purposes, explain, above, onUp, label, summary, focus, floor, mark, onFloor, inBuilding, allFloors, onGo, onGoFolder, onClose }: FolderProps) {
  const files = useMemo(() => entries.flatMap((e) => e.files), [entries]);
  const [all, setAll] = useState(false);
  useEffect(() => setAll(allFloors), [entries, allFloors]);
  const shown = all || !inBuilding ? entries : entries.filter((e) => inBuilding.has(e.path));
  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of files) counts.set(f.language, (counts.get(f.language) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [files]);
  const grouped = entries.some((e) => e.kind === "folder");
  return (
    <Panel title={label || plainFolderName(path)} subtitle={path === "(root)" ? "top folder" : path} focus={focus} onClose={onClose}>
      <p className="lead">
        {summary ? `${summary} ` : ""}
        {count(files.length, "file")}, {count(files.reduce((sum, f) => sum + f.lines, 0), "line")}.
      </p>
      <LanguageBar languages={languages} total={files.length} />
      {above && (
        <div className="panel-actions">
          <button type="button" onClick={onUp}>Up to {above === "(root)" ? "the top folder" : nameOfFile(above)}</button>
        </div>
      )}
      <section>
        <h3>Floors</h3>
        <p className="muted">
          {grouped ? "A floor is a file, or a whole folder you can open. Folders come first, then the files that are used most." : "Every floor is a file. The top ones are used most by other files."} Click one to go inside.
          <span className="keys-hint"> The up and down keys work too.</span>
        </p>
        {explain}
        <FloorList
          floors={shown.map((e) => ({ key: e.path, name: e.name, detail: e.detail, lines: e.lines, about: e.kind === "file" ? purposes.get(e.path) : undefined, color: e.color, onClick: () => (e.kind === "folder" ? onGoFolder(e.path) : onGo(e.path)) }))}
          floor={floor}
          mark={mark}
          onFloor={onFloor}
        />
        {entries.length > shown.length && (
          <button type="button" className="more" onClick={() => setAll(true)}>
            Show all {entries.length}
          </button>
        )}
      </section>
    </Panel>
  );
}

export function LanguageBar({ languages, total }: { languages: [string, number][]; total: number }) {
  return (
    <div className="languages">
      <div className="language-bar" aria-hidden>
        {languages.map(([name, n]) => <span key={name} style={{ width: `${(100 * n) / total}%`, background: colorOf(name) }} />)}
      </div>
      <ul>
        {languages.map(([name, n]) => (
          <li key={name}>
            <span className="swatch" style={{ background: colorOf(name) }} aria-hidden />
            {languageName(name)} <span className="muted">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
