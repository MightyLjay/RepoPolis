"use client";

// The panel that opens when you click something in the city: a building (file) or a district (folder).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { colorOf, languageName } from "../lib/city/colors.ts";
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

interface FileProps {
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

export function FilePanel({ map, file, source, focus, explanation, onGo, onGoFolder, onShowCode, onClose }: FileProps) {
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
      {!media && (
        <div className="panel-actions">
          <button type="button" onClick={() => onShowCode()}>
            Show code
          </button>
          {map.repo.owner && (
            <a className="button" href={`https://github.com/${map.repo.owner}/${map.repo.name}/blob/${map.repo.commit ?? map.repo.ref}/${file.path.split("/").map(encodeURIComponent).join("/")}`} target="_blank" rel="noreferrer">
              Open on GitHub
            </a>
          )}
        </div>
      )}

      <Floors file={file} onShowCode={onShowCode} />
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
const FLOORS_SHOWN = 14;

/** The functions inside a file, drawn as the floors of its building. */
function Floors({ file, onShowCode }: { file: RepoFile; onShowCode: FileProps["onShowCode"] }) {
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [file]);
  if (mediaKind(file.path) || file.parsedBy === "none") return null;
  if (!file.symbols) return <p className="note">We can&apos;t list the functions in {languageName(file.language)} files yet, so this building has no floors.</p>;
  if (!file.symbols.length) return null;

  const longest = Math.max(...file.symbols.map((s) => s.lines));
  const shown = all ? file.symbols : file.symbols.slice(0, FLOORS_SHOWN);
  return (
    <section>
      <h3>Floors</h3>
      <p className="muted">{count(file.symbols.length, "piece")} inside this file, in order. Wider means longer. Click one to see its code.</p>
      <ol className="floors">
        {shown.map((s) => (
          <li key={`${s.line}:${s.name}`} className={s.in ? "floor inner" : "floor"}>
            <button type="button" onClick={() => onShowCode(s.line, s.line + s.lines - 1)} style={{ ["--long" as string]: `${Math.max(6, (100 * s.lines) / longest)}%` }}>
              <code>{s.name}</code>
              <span className="muted">
                {KIND_NAMES[s.kind]}, {count(s.lines, "line")}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {file.symbols.length > shown.length && (
        <button type="button" className="more" onClick={() => setAll(true)}>
          Show all {file.symbols.length}
        </button>
      )}
    </section>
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

interface FolderProps {
  map: RepoMap;
  district: District;
  label: string;
  summary?: string;
  focus: boolean;
  onGo: (path: string) => void;
  onClose: () => void;
}

export function FolderPanel({ map, district, label, summary, focus, onGo, onClose }: FolderProps) {
  const files = useMemo(() => map.files.filter((f) => f.district === district.path).sort((a, b) => b.importedBy - a.importedBy || b.lines - a.lines), [map, district]);
  const languages = Object.entries(district.languages).slice(0, 5);
  return (
    <Panel title={label || plainFolderName(district.path)} subtitle={district.path === "(root)" ? "top folder" : district.path} focus={focus} onClose={onClose}>
      <p className="lead">
        {summary ? `${summary} ` : ""}
        {count(district.files, "file")}, {count(district.lines, "line")}.
      </p>
      <LanguageBar languages={languages} total={district.files} />
      <section>
        <h3>Start with these</h3>
        <p className="muted">The files in this folder that others use most.</p>
        <ul className="roads">
          {files.slice(0, 12).map((f) => (
            <li key={f.path}>
              <button type="button" className="road" onClick={() => onGo(f.path)}>
                <span className="swatch" style={{ background: colorOf(f.language) }} aria-hidden />
                <span className="road-name">{nameOfFile(f.path)}</span>
                <span className="path">{f.importedBy ? `used by ${f.importedBy}` : count(f.lines, "line")}</span>
              </button>
            </li>
          ))}
        </ul>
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
