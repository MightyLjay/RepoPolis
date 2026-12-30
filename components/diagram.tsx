"use client";

import { useEffect, useId, useRef, useState } from "react";
import { toMermaid, type Diagram } from "../lib/tour.ts";

const FONT_SIZE = 15;
/** In a narrow panel a wide diagram shrinks, but its letters never get smaller than this. From there it scrolls sideways. */
const SMALLEST = 11;

interface Props {
  diagram: Diagram;
  night: boolean;
  onGo: (path: string) => void;
}

/** Draws the diagram with Mermaid, which is big and only downloaded when there's something to draw. */
export function DiagramView({ diagram, night, onGo }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const id = `diagram${useId().replace(/\W/g, "")}`;
  const [failed, setFailed] = useState(false);
  const go = useRef(onGo);
  go.current = onGo;

  useEffect(() => {
    let current = true;
    setFailed(false);
    (async () => {
      const { default: mermaid } = await import("mermaid");
      const ink = night ? "#e8f0f2" : "#12303a", paper = night ? "#1a3449" : "#eef4f2", line = night ? "#9db4bd" : "#4d6871";
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict", // text stays text: no scripts, no links, no HTML
        // Plain SVG text. Mermaid 12 only reads this setting here, not under flowchart, and its HTML
        // labels were measured narrower than they draw, which cut the ends off ("Saved and queuec").
        htmlLabels: false,
        theme: "base",
        // Mermaid 12's own look makes every box as wide as the widest, which leaves tiny letters in a panel.
        look: "classic",
        layout: "dagre",
        themeVariables: { primaryColor: paper, primaryTextColor: ink, primaryBorderColor: line, lineColor: line, fontFamily: "inherit", fontSize: `${FONT_SIZE}px` },
        flowchart: { curve: "basis", nodeSpacing: 14, rankSpacing: 24, padding: 7, minNodeWidth: 1, wrappingWidth: roomForNames(diagram) },
      });
      let { svg } = await mermaid.render(id, toMermaid(diagram));
      if (!current || !holder.current) return;
      if (widthOf(svg) > holder.current.clientWidth) {
        // One file that uses many others is narrower from left to right.
        const { svg: sideways } = await mermaid.render(id, toMermaid(diagram, "LR"));
        if (widthOf(sideways) < widthOf(svg)) svg = sideways;
        if (!current || !holder.current) return;
      }
      holder.current.innerHTML = svg;
      holder.current.querySelector("svg")!.style.minWidth = `${Math.floor((widthOf(svg) * SMALLEST) / FONT_SIZE)}px`;
      // Boxes that stand for a file fly there when clicked. The numbers come from toMermaid().
      holder.current.querySelectorAll<SVGGElement>("g.node").forEach((node) => {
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

  const nameOf = (box: string) => diagram.boxes.find((b) => b.id === box)!.label;
  return (
    <figure className="diagram">
      {!failed && <div ref={holder} aria-hidden tabIndex={-1} />}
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
