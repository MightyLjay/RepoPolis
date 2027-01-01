"use client";

import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { legendKey } from "../lib/city/legend.ts";
import { MOST_ROADS } from "../lib/city/roads.ts";
import type { RepoMap } from "../lib/types.ts";
import { count, notInDownload, partOnly } from "../lib/words.ts";
import type { CameraHandle } from "./city/camera.tsx";
import { useMedia } from "./use-media.ts";

export type RoadLayer = "none" | "main" | "all";

const LAYERS: [RoadLayer, string][] = [["none", "None"], ["main", "Between folders"], ["all", "Every road"]];

const LANGUAGES_SHOWN = 8;

interface Props {
  map: RepoMap;
  layer: RoadLayer;
  onLayer: (layer: RoadLayer) => void;
  camera: RefObject<CameraHandle | null>;
  /** True while an answer is open: the key folds away to leave room. */
  quiet: boolean;
}

/**
 * How to read the city, which roads to show, and buttons to move the camera without a mouse.
 * The city page draws again whenever the mouse moves over a building. Nothing here changes then, so it waits.
 */
export const Legend = memo(function Legend({ map, layer, onLayer, camera, quiet }: Props) {
  // Open at first, except on a small or low screen, where it would cover the city and its buttons.
  const cramped = useMedia("(max-width: 60em), (max-height: 38.75em)");
  const [open, setOpen] = useState(!cramped);
  const before = useRef(open);
  // Zooming in on the page or making the window smaller folds it too.
  useEffect(() => {
    if (!cramped) return;
    before.current = false;
    setOpen(false);
  }, [cramped]);
  useEffect(() => {
    if (quiet) before.current = open;
    setOpen(quiet ? false : before.current);
  }, [quiet]);
  const { estimated, types, links, languages } = legendKey(map);
  const [allLanguages, setAllLanguages] = useState(false);
  const shown = allLanguages || languages.length <= LANGUAGES_SHOWN + 1 ? languages : languages.slice(0, LANGUAGES_SHOWN);
  return (
    <>
      <section className={open ? "legend open" : "legend"} aria-label="How to read the city">
        <button type="button" className="legend-title" aria-expanded={open} onClick={() => setOpen(!open)}>
          How to read the city
        </button>
        {open && (
          <div className="legend-body">
            <dl>
              <div><dt>Building</dt> <dd>one file. Taller means more lines, wider means more files use it.</dd></div>
              <div><dt>Rows of windows</dt> <dd>the functions inside it.</dd></div>
              <div><dt>Roof colour</dt> <dd>its language.</dd></div>
              <div><dt>Green sign</dt> <dd>a folder. Click it to see its files as floors.</dd></div>
            </dl>
            <ul className="legend-languages">
              {shown.map(({ color, name }) => (
                <li key={name}><span className="swatch" style={{ background: color }} aria-hidden />{name}</li>
              ))}
              {languages.length > shown.length && <li><button type="button" className="link" onClick={() => setAllLanguages(true)}>{languages.length - shown.length} more</button></li>}
            </ul>
            <fieldset className="layers">
              <legend>Roads</legend>
              <div className="choices">
                {LAYERS.map(([value, text]) => (
                  <label key={value} className={layer === value ? "on" : undefined}>
                    <input type="radio" name="roads" value={value} checked={layer === value} onChange={() => onLayer(value)} />
                    {text}
                  </label>
                ))}
              </div>
            </fieldset>
            {layer === "all" && map.edges.length > MOST_ROADS && <p className="muted small">This project has {count(map.edges.length, "road")}. You see the {MOST_ROADS.toLocaleString("en-US")} that lead to its busiest files.</p>}
            <ul className="road-key">
              {types.has("import") && <li><span className="road-line road-import" aria-hidden />uses code from</li>}
              {types.has("link") && <li><span className="road-line road-link" aria-hidden />{links}</li>}
              {types.has("media") && <li><span className="road-line road-media" aria-hidden />shows an image or font</li>}
              {estimated > 0 && <li><span className="road-line estimated" aria-hidden />estimated, {count(estimated, "road")}</li>}
            </ul>
            {(map.stats.truncated || map.stats.parserNote || map.stats.keptOut) && (
              <p className="muted small">{map.stats.parserNote} {map.stats.truncated && partOnly(map.stats)} {map.stats.keptOut && notInDownload(map.stats.keptOut)}</p>
            )}
          </div>
        )}
      </section>
      <div className="camera-buttons" role="group" aria-label="Camera">
        <button type="button" onClick={() => camera.current?.zoom(1.5)} aria-label="Zoom in"><Icon d="M10 4v12M4 10h12" /></button>
        <button type="button" onClick={() => camera.current?.zoom(1 / 1.5)} aria-label="Zoom out"><Icon d="M4 10h12" /></button>
        <button type="button" onClick={() => camera.current?.turn(45)} aria-label="Turn left"><Icon d="M15.500 13a6 6 0 1 0-1.500 2.200M15.800 17v-4.200h-4.200" flip /></button>
        <button type="button" onClick={() => camera.current?.turn(-45)} aria-label="Turn right"><Icon d="M15.500 13a6 6 0 1 0-1.500 2.200M15.800 17v-4.200h-4.200" /></button>
        <button type="button" onClick={() => camera.current?.overview()} aria-label="Show the whole city"><Icon d="M4 8V4h4M16 8V4h-4M4 12v4h4M16 12v4h-4" /></button>
      </div>
    </>
  );
});

function Icon({ d, flip }: { d: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
