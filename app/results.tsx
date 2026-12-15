"use client";

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { mediaKind } from "../lib/files.ts";
import type { District, RepoFile, RepoMap } from "../lib/types.ts";

// One colour per language, so the skyline already hints at what each district is made of.
const LANGUAGE_COLORS: Record<string, string> = {
  typescript: "#3178c6", tsx: "#5a9bd8", javascript: "#e8c547", python: "#4b8bbe", go: "#00add8",
  java: "#e76f00", kotlin: "#a97bff", rust: "#dea584", ruby: "#cc342d", c: "#8a8f98", cpp: "#f34b7d",
  c_sharp: "#68217a", php: "#777bb4", swift: "#f05138", dart: "#00b4ab", vue: "#41b883",
  svelte: "#ff3e00", css: "#a86fd1", scss: "#c6538c", html: "#e34c26", markdown: "#9aa3ad",
  image: "#e58fb1", video: "#d9663d", audio: "#57a773", font: "#b49a67",
};
const colorOf = (language: string) => LANGUAGE_COLORS[language] ?? "#c3c8cf";

/** "1 file", "2 files", "1,200 files" */
const count = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

/** "840 bytes", "12 KB", "3.4 MB" */
function fileSize(bytes: number): string {
  if (bytes < 1000) return count(bytes, "byte");
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** More bars than this get too thin to see. */
const MAX_BARS = 80;

export function Results({ map }: { map: RepoMap }) {
  const byDistrict = useMemo(() => {
    const groups = new Map<string, RepoFile[]>();
    for (const f of map.files) {
      const list = groups.get(f.district);
      if (list) list.push(f);
      else groups.set(f.district, [f]);
    }
    for (const list of groups.values()) list.sort((a, b) => b.lines - a.lines);
    return groups;
  }, [map]);

  // Counted from the roads, not from importedBy: Go and C# import whole folders, and
  // importedBy only counts single files, so their landmarks would be missing.
  const busiest = useMemo(() => {
    const users = new Map<string, number>();
    for (const e of map.edges) users.set(e.to, (users.get(e.to) ?? 0) + 1);
    return [...users].sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [map]);

  const packages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of map.files) for (const p of f.external) counts.set(p, (counts.get(p) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 15);
  }, [map]);

  const maxLines = useMemo(() => map.files.reduce((max, f) => Math.max(max, f.lines), 1), [map]);
  const media = useMemo(() => map.files.filter((f) => mediaKind(f.path)).length, [map]);
  const roads = useMemo(() => {
    const totals = { import: 0, link: 0, media: 0, estimated: 0 };
    for (const e of map.edges) {
      totals[e.type]++;
      if (e.estimated) totals.estimated++;
    }
    return totals;
  }, [map]);
  const roadKinds = [
    roads.import && count(roads.import, "import"),
    roads.link && count(roads.link, "page link"),
    roads.media && `${roads.media.toLocaleString()} to media`,
  ].filter(Boolean);

  const { repo, stats: s } = map;
  const title = repo.owner ? `${repo.owner}/${repo.name}` : repo.name;

  const download = () => {
    const blob = new Blob([JSON.stringify(map, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${repo.owner ?? "local"}-${repo.name}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="results">
      <div className="results-head">
        <h2>
          {title}
          {repo.commit && <span className="muted"> @ {repo.commit.slice(0, 7)}</span>}
        </h2>
        <button type="button" onClick={download}>
          Download map data
        </button>
      </div>

      <div className="stats">
        <Stat label="Files (buildings)" value={s.files} detail={media ? `${media.toLocaleString()} are images or other media` : undefined} />
        <Stat label="Lines" value={s.lines} />
        <Stat label="Districts" value={map.districts.length} />
        <Stat label="Roads" value={s.edges} detail={roadKinds.join(" · ")} />
      </div>

      {(roads.estimated > 0 || s.truncated || s.parserNote) && (
        <p className="note">
          {s.parserNote ??
            (roads.estimated > 0 &&
              `${roads.estimated.toLocaleString()} of ${count(s.edges, "road")} ${roads.estimated === 1 ? "is an estimate" : "are estimates"}, found by searching the text, so double-check before relying on ${roads.estimated === 1 ? "it" : "them"}.`)}
          {s.truncated && " This project is very big, so only part of it is mapped."}
        </p>
      )}

      <h3>Skyline preview</h3>
      <p className="muted">Each bar is a file, and taller means more lines. Images and other media are the shortest bars. Point at or tap a bar to see which file it is.</p>
      <div className="districts">
        {map.districts.map((d) => (
          <DistrictCard key={d.path} district={d} files={byDistrict.get(d.path) ?? []} maxLines={maxLines} />
        ))}
      </div>

      <div className="columns">
        <div>
          <h3>Busiest places</h3>
          <p className="muted">The files and folders most others depend on. These become the city&apos;s landmarks.</p>
          {busiest.length ? (
            <ol className="list">
              {busiest.map(([path, users]) => (
                <li key={path}>
                  <code>{path}</code> <span className="muted">used by {count(users, "file")}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No connections found between files.</p>
          )}
        </div>
        <div>
          <h3>Outside packages</h3>
          <p className="muted">Code this project uses but doesn&apos;t contain.</p>
          {packages.length ? (
            <ul className="list">
              {packages.map(([name, users]) => (
                <li key={name}>
                  <code>{name}</code> <span className="muted">in {count(users, "file")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None found.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function DistrictCard({ district, files, maxLines }: { district: District; files: RepoFile[]; maxLines: number }) {
  const [picked, setPicked] = useState(-1);
  const bars = files.slice(0, MAX_BARS);
  const hidden = files.length - bars.length;
  const file = bars[picked];
  const name = district.path === "(root)" ? "Top level" : district.path;

  // Pick the bar above the pointer, so thin bars are easy to hit with a finger.
  const pickAt = (e: PointerEvent<HTMLDivElement>) => {
    const index = [...e.currentTarget.children].findIndex((bar) => e.clientX <= bar.getBoundingClientRect().right + 1);
    setPicked(index === -1 ? bars.length - 1 : index);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setPicked((i) => Math.min(bars.length - 1, Math.max(0, i + step)));
  };

  return (
    <div className="district">
      <div className="district-head">
        <strong title={name}>{name}</strong>
        <span className="muted">
          {count(district.files, "file")} · {count(district.lines, "line")}
        </span>
      </div>
      <div
        className="skyline"
        role="group"
        tabIndex={0}
        aria-label={`Files in ${name}. Use the left and right arrow keys to look at each one.`}
        onPointerMove={pickAt}
        onPointerDown={pickAt}
        onKeyDown={onKeyDown}
      >
        {bars.map((f, i) => (
          <div
            key={f.path}
            className={i === picked ? "building picked" : "building"}
            style={{
              height: `${8 + 92 * Math.sqrt(f.lines / maxLines)}%`,
              background: colorOf(f.language),
              opacity: f.parsedBy === "regex" ? 0.6 : 1,
            }}
          />
        ))}
      </div>
      <div className="details" aria-live="polite">
        {file ? (
          <>
            <code>{file.path}</code>
            <span className="muted">
              {mediaKind(file.path) ? fileSize(file.bytes) : count(file.lines, "line")} · used by {count(file.importedBy, "file")}
              {file.parsedBy === "regex" && " · its roads are estimates"}
            </span>
          </>
        ) : (
          <span className="muted">{hidden > 0 ? `Showing the ${MAX_BARS} biggest. ${count(hidden, "smaller file")} not shown.` : ""}</span>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      <strong>{value.toLocaleString()}</strong>
      {detail && <span className="muted stat-detail">{detail}</span>}
    </div>
  );
}
