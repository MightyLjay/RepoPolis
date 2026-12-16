"use client";

// The panel that opens when you click something in the city: a building (file) or a district (folder).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { colorOf, languageName } from "../lib/city/colors.ts";
import { filesByUse, nameInFolder } from "../lib/city/floors.ts";
import { plainFolderName } from "../lib/city/signs.ts";
import { mediaKind } from "../lib/files.ts";
import { rawFileUrl, type ProjectSource } from "../lib/source.ts";
import type { CodeSymbol, District, Edge, RepoFile, RepoMap } from "../lib/types.ts";
import { count, fileSize, nameOfFile } from "../lib/words.ts";

interface PanelProps {
  title: string;
  subtitle?: string;
  color?: string;
  /** Move keyboard focus here, for people who arrived through search or a link instead of a click. */
  focus: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function Panel({ title, subtitle, color, focus, onClose, children }: PanelProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus, title, subtitle]);
  return (
    <aside className="panel" aria-label={title}>
      <header className="panel-head">
        <div>
          <h2 ref={heading} tabIndex={-1}>
            {color && <span className="swatch" style={{ background: color }} aria-hidden />}
            {title}
          </h2>
          {subtitle && <p className="path">{subtitle}</p>}
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
      </header>
      <div className="panel-body">{children}</div>
    </aside>
  );
}

/** Lets the list in the panel and the floors in the city point at each other. */
interface FloorLink {
  /** The floor the mouse is on, in the city or in the list. */
  floor: string | null;
  onFloor: (key: string | null) => void;
  /** The floors the building has room for. The list starts with the same ones. */
  inBuilding: Set<string> | null;
  /** Someone clicked the "and 80 more" floor. */
  allFloors: boolean;
}

interface FileProps extends FloorLink {
  map: RepoMap;
  file: RepoFile;
  source: ProjectSource;
  focus: boolean;
  /** The AI explanation, when there is one. */
  explanation?: ReactNode;
  onGo: (path: string) => void;
  onGoFolder: (path: string) => void;
  onShowCode: (from?: number, to?: number) => void;
  onClose: () => void;
}

export function FilePanel({ map, file, source, focus, explanation, floor, onFloor, inBuilding, allFloors, onGo, onGoFolder, onShowCode, onClose }: FileProps) {
  const uses = useMemo(() => map.edges.filter((e) => e.from === file.path), [map, file]);
  const usedBy = useMemo(() => map.edges.filter((e) => e.to === file.path), [map, file]);
  const media = mediaKind(file.path);

  return (
    <Panel title={nameOfFile(file.path)} subtitle={file.path} color={colorOf(file.language)} focus={focus} onClose={onClose}>
      <p className="lead">
        {media ? `${languageName(file.language).replace(/s$/, "")} file, ${fileSize(file.bytes)}.` : `${languageName(file.language)}, ${count(file.lines, "line")}.`}{" "}
        {usedBy.length ? `${count(usedBy.length, "other file")} ${usedBy.length === 1 ? "uses" : "use"} it.` : "No other file in this project uses it directly."}
      </p>
      {explanation}
      {media === "image" && source.kind === "github" && map.repo.owner && (
        <img className="preview" src={rawFileUrl(map.repo, file.path)} alt={`Preview of ${nameOfFile(file.path)}`} loading="lazy" />
      )}
      <div className="panel-actions">
        {!media && (
          <button type="button" onClick={() => onShowCode()}>
            Show code
          </button>
        )}
        <button type="button" onClick={() => onGoFolder(file.district)}>
          Open its folder
        </button>
        {!media && map.repo.owner && (
            <a className="button" href={`https://github.com/${map.repo.owner}/${map.repo.name}/blob/${map.repo.commit ?? map.repo.ref}/${file.path.split("/").map(encodeURIComponent).join("/")}`} target="_blank" rel="noreferrer">
              Open on GitHub
            </a>
        )}
      </div>

      <Floors file={file} floor={floor} onFloor={onFloor} inBuilding={inBuilding} allFloors={allFloors} onShowCode={onShowCode} />
      <Roads title="Uses" roads={uses} end="to" onGo={onGo} onGoFolder={onGoFolder} />
      <Roads title="Used by" roads={usedBy} end="from" onGo={onGo} onGoFolder={onGoFolder} />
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

const KIND_NAMES: Record<CodeSymbol["kind"], string> = { function: "function", class: "class", method: "method", type: "type" };
/** The functions inside a file, drawn as the floors of its building. */
function Floors({ file, floor, onFloor, inBuilding, allFloors, onShowCode }: FloorLink & { file: RepoFile; onShowCode: FileProps["onShowCode"] }) {
  const [all, setAll] = useState(false);
  useEffect(() => setAll(allFloors), [file, allFloors]);
  if (mediaKind(file.path) || file.parsedBy === "none") return null;
  if (!file.symbols) return <p className="note">We can&apos;t list the functions in {languageName(file.language)} files yet, so this building has no floors.</p>;
  if (!file.symbols.length) return null;

  const keyOf = (s: CodeSymbol) => `${s.line}:${s.name}`;
  const shown = all || !inBuilding ? file.symbols : file.symbols.filter((s) => inBuilding.has(keyOf(s)));
  const most = file.symbols.length > shown.length ? " These are the longest ones." : "";
  return (
    <section>
      <h3>Floors</h3>
      <p className="muted">{file.symbols.length === 1 ? "One piece inside this file. Click it to see its code." : `${count(file.symbols.length, "piece")} inside this file, in order. Wider means longer.${most} Click one to see its code.`}</p>
      <FloorList
        floors={shown.map((s) => ({ key: keyOf(s), name: s.name, detail: `${KIND_NAMES[s.kind]}, ${count(s.lines, "line")}`, lines: s.lines, inner: !!s.in, onClick: () => onShowCode(s.line, s.line + s.lines - 1) }))}
        floor={floor}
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
  color?: string;
  inner?: boolean;
  onClick: () => void;
}

function FloorList({ floors, floor, onFloor }: Pick<FloorLink, "floor" | "onFloor"> & { floors: ListedFloor[] }) {
  const longest = Math.max(1, ...floors.map((f) => f.lines));
  return (
    <ol className="floors" onPointerLeave={() => onFloor(null)}>
      {floors.map((f) => (
        <li key={f.key} className={f.inner ? "floor inner" : "floor"} data-on={f.key === floor || undefined}>
          <button type="button" onClick={f.onClick} onPointerEnter={() => onFloor(f.key)} onFocus={() => onFloor(f.key)} style={{ ["--long" as string]: `${Math.max(6, (100 * f.lines) / longest)}%` }}>
            <code>
              {f.color && <span className="swatch" style={{ background: f.color }} aria-hidden />}
              {f.name}
            </code>
            <span className="muted">{f.detail}</span>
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
                <span className="road-name">{isFolder ? `${path}/` : nameOfFile(path)}</span>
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
  map: RepoMap;
  district: District;
  label: string;
  summary?: string;
  focus: boolean;
  onGo: (path: string) => void;
  onClose: () => void;
}

export function FolderPanel({ map, district, label, summary, focus, floor, onFloor, inBuilding, allFloors, onGo, onClose }: FolderProps) {
  const files = useMemo(() => filesByUse(map.files.filter((f) => f.district === district.path)), [map, district]);
  const [all, setAll] = useState(false);
  useEffect(() => setAll(allFloors), [district, allFloors]);
  const shown = all || !inBuilding ? files : files.filter((f) => inBuilding.has(f.path));
  const languages = Object.entries(district.languages).slice(0, 5);
  return (
    <Panel title={label || plainFolderName(district.path)} subtitle={district.path === "(root)" ? "top folder" : district.path} focus={focus} onClose={onClose}>
      <p className="lead">
        {summary ? `${summary} ` : ""}
        {count(district.files, "file")}, {count(district.lines, "line")}.
      </p>
      <LanguageBar languages={languages} total={district.files} />
      <section>
        <h3>Floors</h3>
        <p className="muted">Every floor is a file. The top ones are used most by other files. Click one to go inside.</p>
        <FloorList
          floors={shown.map((f) => ({ key: f.path, name: nameInFolder(f.path, district.path), detail: mediaKind(f.path) ? fileSize(f.bytes) : count(f.lines, "line"), lines: f.lines, color: colorOf(f.language), onClick: () => onGo(f.path) }))}
          floor={floor}
          onFloor={onFloor}
        />
        {files.length > shown.length && (
          <button type="button" className="more" onClick={() => setAll(true)}>
            Show all {files.length}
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
