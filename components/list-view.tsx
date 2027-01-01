"use client";

import { useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { colorOf } from "../lib/city/colors.ts";
import { plainFolderName } from "../lib/city/signs.ts";
import { isUnread, mediaKind } from "../lib/files.ts";
import type { Purpose } from "../lib/purpose.ts";
import { knowsUsers } from "../lib/reading.ts";
import type { District, RepoFile, RepoMap } from "../lib/types.ts";
import { howUsedShort, usageOf } from "../lib/usage.ts";
import { count, fileSize, notInDownload, partOnly } from "../lib/words.ts";
import { FileGuide } from "./file-guide.tsx";
import { LongName } from "./long-name.tsx";

/** More bars than this get too thin to see. */
const MAX_BARS = 80;

/** The whole map as text and simple bars, for anyone who can't use or doesn't want the 3D view. */
interface Props {
  map: RepoMap;
  labels: Record<string, string>;
  purposes: Map<string, Purpose>;
  /** True when the visitor came to read what each file is for. */
  atGuide: boolean;
  /** The button that lets the AI explain the files of one folder. */
  explainFolder: (folder: string) => ReactNode;
  onGo: (path: string) => void;
}

export function ListView({ map, labels, purposes, atGuide, explainFolder, onGo }: Props) {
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
    return [...usageOf(map)].filter(([, { uses }]) => uses).sort((a, b) => b[1].uses - a[1].uses).slice(0, 10);
  }, [map]);

  const packages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of map.files) for (const p of f.external) counts.set(p, (counts.get(p) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 15);
  }, [map]);

  const maxLines = useMemo(() => map.files.reduce((max, f) => Math.max(max, f.lines), 1), [map]);
  const media = useMemo(() => map.files.filter((f) => mediaKind(f.path)).length, [map]);
  const roads = useMemo(() => {
    const totals = { import: 0, link: 0, media: 0, asks: 0, estimated: 0 };
    for (const e of map.edges) {
      totals[e.asks ? "asks" : e.type]++;
      if (e.estimated) totals.estimated++;
    }
    return totals;
  }, [map]);
  const roadKinds = [
    roads.import && count(roads.import, "import"),
    roads.link && count(roads.link, "page link"),
    roads.asks && count(roads.asks, "request"),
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
          <LongName text={title} />
          {repo.commit && <>{" "}<span className="muted version">@ {repo.commit.slice(0, 7)}</span></>}
        </h2>
        <button type="button" onClick={download}>
          Download map data
        </button>
      </div>

      <div className="stats">
        <Stat label="Files (buildings)" value={s.files} detail={media ? `${media.toLocaleString()} ${media === 1 ? "is an image" : "are images"} or other media` : undefined} />
        <Stat label="Lines" value={s.lines} />
        <Stat label="Districts" value={map.districts.length} />
        <Stat label="Roads" value={s.edges} detail={roadKinds.join(", ")} />
      </div>

      {(roads.estimated > 0 || s.truncated || s.parserNote || s.keptOut) && (
        <p className="note">
          {s.parserNote ??
            (roads.estimated > 0 &&
              `${roads.estimated.toLocaleString()} of ${count(s.edges, "road")} ${roads.estimated === 1 ? "is an estimate" : "are estimates"}, found by searching the text, so double-check before relying on ${roads.estimated === 1 ? "it" : "them"}.`)}
          {s.truncated && ` ${partOnly(s)}`}
          {s.keptOut && ` ${notInDownload(s.keptOut)}`}
        </p>
      )}

      <FileGuide map={map} labels={labels} purposes={purposes} start={atGuide} explainFolder={explainFolder} onGo={onGo} />

      <h3>Districts</h3>
      <p className="muted">Each bar is a file, and taller means more lines. Images and other media are the shortest bars. Point at or tap a bar to see which file it is.</p>
      <div className="districts">
        {map.districts.map((d) => (
          <DistrictCard key={d.path} map={map} district={d} label={labels[d.path]} files={byDistrict.get(d.path) ?? []} maxLines={maxLines} />
        ))}
      </div>

      <div className="columns">
        <div>
          <h3>Busiest places</h3>
          <p className="muted">The files and folders most others depend on. These become the city&apos;s landmarks.</p>
          {busiest.length ? (
            <ol className="list">
              {busiest.map(([path, usage]) => (
                <li key={path}>
                  <button type="button" className="link" onClick={() => onGo(path)}>
                    <code>{path}</code>
                  </button>{" "}
                  <span className="muted">{howUsedShort(usage)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No file here is used by another one.</p>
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

function DistrictCard({ map, district, label, files, maxLines }: { map: RepoMap; district: District; label?: string; files: RepoFile[]; maxLines: number }) {
  const [picked, setPicked] = useState(-1);
  const bars = files.slice(0, MAX_BARS);
  const hidden = files.length - bars.length;
  const file = bars[picked];
  const path = district.path === "(root)" ? "top folder" : district.path;
  const name = label || plainFolderName(district.path);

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
        <div>
          <h4>{name}</h4>
          <code title={path}>{path}</code>
        </div>
        <span className="muted">
          {count(district.files, "file")}, {count(district.lines, "line")}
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
              {isUnread(file) ? fileSize(file.bytes) : count(file.lines, "line")}{(usageOf(map).has(file.path) || knowsUsers(file)) && `, ${howUsedShort(usageOf(map).get(file.path))}`}
              {file.parsedBy === "regex" && ". Its roads are estimates."}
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
