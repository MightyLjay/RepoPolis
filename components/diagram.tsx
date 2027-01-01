"use client";

import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { commonWord, rowsOf, toMermaid, type Diagram, type Drawing } from "../lib/tour.ts";
import { textScale } from "./use-media.ts";

/** In pixels, with text of the usual size. */
const FONT_SIZE = 15;
/** In a narrow panel a wide diagram shrinks, but its letters never get smaller than this. If nothing else helps, it scrolls sideways. */
const SMALLEST = 11;
/** How high a row of boxes is with the arrows below it, and what the last row has less, for text of the usual size. */
const ROW = 80, NO_ARROWS_BELOW = 31;

/** True once there's a real diagram to draw. */
let isAsked = false;

/**
 * Gets what draws the diagrams before anyone asks for one. It's big, so not for someone who told the browser to save data.
 * Mermaid only downloads its parts for a drawing like ours when it makes one, so it draws two boxes that nobody sees.
 */
export async function fetchDiagramsEarly() {
  if (isAsked || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  try {
    const { default: mermaid } = await import("mermaid");
    if (isAsked) return;
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", look: "classic", layout: "dagre" });
    await mermaid.render("diagram-early", "flowchart TD\na --> b");
  } catch {
    // The first real diagram tries again.
  }
}

interface Props {
  diagram: Diagram;
  night: boolean;
  onGo: (path: string) => void;
}

/** Draws the diagram with Mermaid. Until it's there, the box keeps room for it, so the list below doesn't jump away from your finger. */
export function DiagramView({ diagram, night, onGo }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const id = `diagram${useId().replace(/\W/g, "")}`;
  const [failed, setFailed] = useState(false);
  const [below, setBelow] = useState("");
  const go = useRef(onGo);
  go.current = onGo;

  useEffect(() => {
    let current = true;
    isAsked = true;
    setFailed(false);
    (async () => {
      const { default: mermaid } = await import("mermaid");
      const ink = night ? "#e8f0f2" : "#12303a", paper = night ? "#1a3449" : "#eef4f2", line = night ? "#9db4bd" : "#4d6871";
      const scale = textScale();
      const setUp = (tight?: boolean) => mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict", // text stays text: no scripts, no links, no HTML
        // Plain SVG text. Mermaid 12 only reads this setting here, not under flowchart, and its HTML
        // labels were measured narrower than they draw, which cut the ends off ("Saved and queuec").
        htmlLabels: false,
        theme: "base",
        // Mermaid 12's own look makes every box as wide as the widest, which leaves tiny letters in a panel.
        look: "classic",
        layout: "dagre",
        themeVariables: { primaryColor: paper, primaryTextColor: ink, primaryBorderColor: line, lineColor: line, fontFamily: "inherit", fontSize: `${FONT_SIZE * scale}px` },
        flowchart: { curve: "basis", nodeSpacing: tight ? 4 : 14, rankSpacing: 24, padding: tight ? 4 : 7, minNodeWidth: 1, wrappingWidth: roomForNames(diagram) * scale },
      });
      const common = commonWord(diagram);
      const least = (svg: string) => Math.floor((widthOf(svg) * SMALLEST) / FONT_SIZE);
      // The plain drawing first. When part of it would be out of sight: long names on several lines, then the boxes
      // closer together, and then the word that most arrows say only once, below the drawing.
      const ways: Drawing[] = [{}, { narrow: true }, { narrow: true, tight: true }];
      if (common) ways.push({ narrow: true, without: common.word }, { narrow: true, without: common.word, tight: true });
      let svg = "", without: string | undefined;
      for (const way of ways) {
        setUp(way.tight);
        // One file that uses many others is narrower from left to right.
        for (const direction of ["TD", "LR"] as const) {
          const { svg: drawn } = await mermaid.render(id, toMermaid(diagram, { ...way, direction }));
          if (!current || !holder.current) return;
          if (!svg || widthOf(drawn) < widthOf(svg)) [svg, without] = [drawn, way.without];
          if (widthOf(svg) <= holder.current.clientWidth) break;
        }
        if (least(svg) <= holder.current!.clientWidth) break;
      }
      holder.current!.innerHTML = svg;
      holder.current!.querySelector("svg")!.style.minWidth = `${least(svg)}px`;
      setBelow((without && common?.meaning) || "");
      // Boxes that stand for a file fly there when clicked. The numbers come from toMermaid().
      holder.current!.querySelectorAll<SVGGElement>("g.node").forEach((node) => {
        const path = diagram.boxes[Number(/-n(\d+)-/.exec(node.id)?.[1])]?.path;
        if (!path) return;
        node.classList.add("goes-somewhere");
        node.addEventListener("click", () => go.current(path));
      });
    })().catch(() => {
      document.getElementById(`d${id}`)?.remove(); // Mermaid leaves its workspace behind when it fails
      if (current) setFailed(true);
    });
    return () => { current = false; };
  }, [diagram, night, id]);

  const room = { "--room": `${(rowsOf(diagram) * ROW - NO_ARROWS_BELOW) / 16}rem` } as CSSProperties;
  const nameOf = (box: string) => diagram.boxes.find((b) => b.id === box)!.label;
  return (
    <figure className="diagram">
      {!failed && <div ref={holder} style={room} aria-hidden tabIndex={-1} />}
      {!failed && below && <figcaption aria-hidden>{below}</figcaption>}
      {/* The same steps as text, for screen readers and for when the drawing fails. */}
      <ol className={failed ? undefined : "visually-hidden"}>
        {diagram.arrows.map((a, i) => <li key={i}>{nameOf(a.from)} {a.label || "leads to"}: {nameOf(a.to)}</li>)}
      </ol>
    </figure>
  );
}

/** Wide enough for the longest name: Mermaid cuts a longer word anywhere, as in "StaffDashboard.t" and "sx". */
const roomForNames = ({ boxes }: Diagram) => Math.min(300, Math.max(120, ...boxes.flatMap((b) => b.label.split(" ")).map((word) => word.length * 10)));

const widthOf = (svg: string) => Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)?.[1] ?? 0);
