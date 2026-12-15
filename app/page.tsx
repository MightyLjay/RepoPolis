"use client";

import { useMemo, useState } from "react";
import type { RepoFile, RepoMap } from "../lib/types.ts";

const EXAMPLES = ["sindresorhus/ky", "pallets/flask", "gin-gonic/gin"];

// One colour per language, so the skyline already hints at what each district is made of.
const LANGUAGE_COLORS: Record<string, string> = {
  typescript: "#3178c6", tsx: "#5a9bd8", javascript: "#e8c547", python: "#4b8bbe", go: "#00add8",
  java: "#e76f00", kotlin: "#a97bff", rust: "#dea584", ruby: "#cc342d", c: "#8a8f98", cpp: "#f34b7d",
  c_sharp: "#68217a", php: "#777bb4", swift: "#f05138", dart: "#00b4ab", vue: "#41b883",
  svelte: "#ff3e00", css: "#a86fd1", scss: "#c6538c", html: "#e34c26", markdown: "#9aa3ad",
};
const colorOf = (language: string) => LANGUAGE_COLORS[language] ?? "#c3c8cf";

export default function Home() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [map, setMap] = useState<RepoMap | null>(null);

  async function analyze(target = url) {
    if (!target.trim()) {
      setError("Paste a GitHub repo link first.");
      return;
    }
    setLoading(true);
    setError("");
    setMap(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      setMap(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page">
      <header className="hero">
        <h1>RepoAtlas</h1>
        <p>Paste a GitHub repo and see how its code is laid out. The 3D city comes next; this is the map data it's built from.</p>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            analyze();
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
          <button type="submit" disabled={loading}>
            {loading ? "Reading…" : "Map it"}
          </button>
        </form>
        <div className="examples">
          Try:{" "}
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="chip"
              onClick={() => {
                setUrl(ex);
                analyze(ex);
              }}
            >
              {ex}
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        {loading && <p className="muted">Downloading the repo and reading every file…</p>}
      </header>

      {map && <Results map={map} />}
    </main>
  );
}

function Results({ map }: { map: RepoMap }) {
  const byDistrict = useMemo(() => {
    const groups = new Map<string, RepoFile[]>();
    for (const f of map.files) {
      const list = groups.get(f.district);
      if (list) list.push(f);
      else groups.set(f.district, [f]);
    }
    return groups;
  }, [map]);

  const maxLines = Math.max(1, ...map.files.map((f) => f.lines));
  const busiest = [...map.files].filter((f) => f.importedBy > 0).sort((a, b) => b.importedBy - a.importedBy).slice(0, 10);
  const packages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of map.files) for (const p of f.external) counts.set(p, (counts.get(p) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 15);
  }, [map]);

  const download = () => {
    const blob = new Blob([JSON.stringify(map, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${map.repo.owner ?? "local"}-${map.repo.name}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const s = map.stats;
  return (
    <section className="results">
      <div className="results-head">
        <h2>
          {map.repo.owner}/{map.repo.name}
          {map.repo.commit && <span className="muted"> @ {map.repo.commit.slice(0, 7)}</span>}
        </h2>
        <button type="button" onClick={download}>
          Download map data
        </button>
      </div>

      <div className="stats">
        <Stat label="Files (buildings)" value={s.files} />
        <Stat label="Lines of code" value={s.lines} />
        <Stat label="Districts" value={map.districts.length} />
        <Stat label="Roads (imports)" value={s.edges} />
      </div>

      {(s.estimatedFiles > 0 || s.truncated || s.parserNote) && (
        <p className="note">
          {s.parserNote ?? `${s.estimatedFiles} files were read with regex, so their roads are estimated.`}
          {s.truncated && " This repo is big, so only part of it is mapped."}
        </p>
      )}

      <h3>Skyline preview</h3>
      <p className="muted">Each bar is a file; taller means more lines. Hover a building for details.</p>
      <div className="districts">
        {map.districts.map((d) => {
          const members = [...(byDistrict.get(d.path) ?? [])].sort((a, b) => b.lines - a.lines).slice(0, 80);
          return (
            <div className="district" key={d.path}>
              <div className="district-head">
                <strong>{d.path}</strong>
                <span className="muted">
                  {d.files} files · {d.lines.toLocaleString()} lines
                </span>
              </div>
              <div className="skyline">
                {members.map((f) => (
                  <div
                    key={f.path}
                    className="building"
                    title={`${f.path}\n${f.lines} lines · ${f.language}\nUsed by ${f.importedBy} file(s)${f.parsedBy === "regex" ? "\n(estimated)" : ""}`}
                    style={{
                      height: `${8 + 92 * Math.sqrt(f.lines / maxLines)}%`,
                      background: colorOf(f.language),
                      opacity: f.parsedBy === "regex" ? 0.6 : 1,
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="columns">
        <div>
          <h3>Busiest files</h3>
          <p className="muted">The files most others depend on. These become the city's landmarks.</p>
          <ol className="list">
            {busiest.map((f) => (
              <li key={f.path}>
                <code>{f.path}</code> <span className="muted">used by {f.importedBy}</span>
              </li>
            ))}
            {!busiest.length && <li className="muted">No connections found between files.</li>}
          </ol>
        </div>
        <div>
          <h3>Outside packages</h3>
          <p className="muted">Code this repo uses but doesn't contain.</p>
          <ul className="list">
            {packages.map(([name, count]) => (
              <li key={name}>
                <code>{name}</code> <span className="muted">in {count} files</span>
              </li>
            ))}
            {!packages.length && <li className="muted">None found.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      <strong>{value.toLocaleString()}</strong>
    </div>
  );
}
