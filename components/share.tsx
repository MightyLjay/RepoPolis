"use client";

import { useEffect, useRef, useState } from "react";
import { badgeMarkdown, cityLink, tourLink } from "../lib/share.ts";
import type { Answer } from "../lib/tour.ts";
import type { RepoMap } from "../lib/types.ts";

/** A button that copies text and says so. If copying isn't allowed, it shows the text to copy by hand. */
export function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState(""), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  useEffect(() => setState(""), [text]);

  const copy = () => {
    // Missing on pages without https.
    if (!navigator.clipboard) return setState("failed");
    navigator.clipboard.writeText(text).then(() => setState("copied"), () => setState("failed"));
  };
  return (
    <>
      <button type="button" className={primary ? "primary" : undefined} onClick={copy} disabled={!text}>
        <span aria-live="polite">{state === "copied" ? "Copied" : label}</span>
      </button>
      {state === "failed" && <input className="copy-by-hand" readOnly value={text} aria-label="Copy this" onFocus={(e) => e.target.select()} autoFocus />}
    </>
  );
}

/** Copies a link that opens this same tour. */
export function ShareTour({ map, answer }: { map: RepoMap; answer: Answer }) {
  const [link, setLink] = useState("");
  // Made ahead of time, because a browser only allows copying right after a click.
  useEffect(() => {
    let current = true;
    setLink("");
    tourLink(window.location.origin, map, answer).then((l) => current && setLink(l), () => {});
    return () => { current = false; };
  }, [map, answer]);
  return <CopyButton text={link} label="Copy tour link" />;
}

/** Sharing the whole city: a link, and a badge for the project's README. */
export function ShareWindow({ map, onClose }: { map: RepoMap; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const origin = window.location.origin;
  const { owner, name, commit } = map.repo;
  const badge = badgeMarkdown(origin, map.repo);
  // The server draws the picture when someone first asks for it, which takes a few seconds.
  const [picture, setPicture] = useState<"drawing" | "ready" | "failed">("drawing");
  return (
    <dialog ref={dialog} className="window share-window" aria-labelledby="share-title" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="window-body">
        <header>
          <h2 id="share-title">Share this city</h2>
          <button type="button" className="icon-button" onClick={() => dialog.current?.close()} aria-label="Close">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
          </button>
        </header>
        <div className={`share-picture ${picture}`}>
          {picture !== "failed" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/picture/${owner}/${name}${commit ? `?ref=${commit}` : ""}`} width={1200} height={630} alt={`The city of ${owner}/${name} at night`} onLoad={() => setPicture("ready")} onError={() => setPicture("failed")} />
          )}
          {picture !== "ready" && (
            <p role="status">
              {picture === "drawing" ? "Drawing a picture of the city…" : "The picture isn't available right now. The links below still work."}
              {picture === "drawing" && <span className="dashes" aria-hidden />}
            </p>
          )}
        </div>
        <section>
          <h3>Link</h3>
          <p className="muted">Always shows the newest code. To share one exact version, copy the second link.</p>
          <div className="panel-actions">
            <CopyButton text={`${origin}/${owner}/${name}`} label="Copy link" primary />
            <CopyButton text={cityLink(origin, map.repo)} label="Copy link to this version" />
          </div>
        </section>
        <section>
          <h3>Badge for the README</h3>
          <p className="muted">Paste this in the project&apos;s README on GitHub. Clicking the badge opens the city.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/badge/${owner}/${name}.svg`} width={222} height={28} alt="Badge: Explore this repo as a city" onError={(e) => { e.currentTarget.hidden = true; }} />
          <code className="snippet">{badge}</code>
          <div className="panel-actions"><CopyButton text={badge} label="Copy badge" /></div>
          {/^(localhost|127\.)/.test(window.location.hostname) && <p className="note">You&apos;re running RepoPolis on your own computer, so links and badges only work here. Copy them from the online version to share them.</p>}
        </section>
      </div>
    </dialog>
  );
}
