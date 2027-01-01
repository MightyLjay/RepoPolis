"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { Stop } from "../lib/tour.ts";
import { LongName, Sentence } from "./long-name.tsx";

interface Props {
  stops: Stop[];
  /** What to call each file, by its path. */
  names: Map<string, string>;
  current: number;
  onStop: (index: number) => void;
  onFinish: () => void;
  onOpenFile: (path: string) => void;
  /** Called with how many pixels of the city this card covers, counted from the bottom. */
  onCover: (pixels: number) => void;
}

/** The caption at each stop, with buttons to walk on. The arrow keys work too. */
export function TourBar({ stops, names, current, onStop, onFinish, onOpenFile, onCover }: Props) {
  const stop = stops[current];
  const last = current === stops.length - 1;
  const next = useRef<HTMLButtonElement>(null);
  // Enter walks on from the first stop, without reaching for the mouse.
  useEffect(() => {
    next.current?.focus({ preventScroll: true });
  }, []);

  // A long caption or a small screen makes the card higher. The camera has to know that before it flies to the stop.
  const card = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const it = card.current!;
    const measure = () => it.offsetParent && onCover(it.offsetParent.clientHeight - it.offsetTop);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(it);
    return () => watch.disconnect();
  }, [current, onCover]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Also not when something on the page used the key already, like the bars of a district.
      if (e.defaultPrevented || (e.target as HTMLElement).closest("input, dialog") || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowRight" && !last) onStop(current + 1);
      if (e.key === "ArrowLeft" && current > 0) onStop(current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, last, onStop]);

  return (
    <section className="tour-bar" aria-label="Guided tour" ref={card}>
      <div className="tour-progress" aria-hidden>
        {stops.map((s, i) => <span key={s.path} className={i <= current ? "done" : undefined} />)}
      </div>
      <div aria-live="polite">
        <p className="tour-title">
          <span className="stop-number">{current + 1}</span>
          <strong><LongName text={stop.title} /></strong>
          <span className="visually-hidden"> Stop {current + 1} of {stops.length}.</span>
          {!stop.title.endsWith(names.get(stop.path)!) && <span className="path"><LongName text={names.get(stop.path)!} /></span>}
        </p>
        <p className="tour-caption"><Sentence text={stop.caption} /></p>
      </div>
      <div className="tour-buttons">
        <button type="button" onClick={() => onOpenFile(stop.path)}>Look inside</button>
        <span className="spacer" />
        <button type="button" onClick={() => current > 0 && onStop(current - 1)} aria-disabled={current === 0}>Back</button>
        <button type="button" ref={next} className="primary" onClick={() => (last ? onFinish() : onStop(current + 1))}>{last ? "Finish" : "Next stop"}</button>
      </div>
    </section>
  );
}
