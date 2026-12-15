"use client";

import type { Explained } from "./use-guide.ts";

/** The plain-English part of a file's panel. Made only when asked, to save the free AI limit. */
export function ExplanationView({ state, onExplain }: { state: Explained | undefined; onExplain: () => void }) {
  if (!state) return <button type="button" className="primary explain" onClick={onExplain}>Explain in plain English</button>;
  if (state.status === "busy") {
    return (
      <div role="status">
        <p className="lead">Reading this file.</p>
        <span className="dashes" aria-hidden />
      </div>
    );
  }
  if (state.status === "failed") {
    return (
      <div className="note">
        <p>{state.error}</p>
        <button type="button" className="link" onClick={onExplain}>Try again</button>
      </div>
    );
  }
  const { role, text, comparison, parts } = state.data;
  return (
    <section className="explanation">
      <h3>{role}</h3>
      <p>{text}</p>
      <p>{comparison}</p>
      {parts.length > 0 && (
        <dl>
          {parts.map((p) => (
            <div key={p.name}>
              <dt><code>{p.name}</code></dt>
              <dd>{p.text}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="muted small">Written by AI. It can be wrong.</p>
    </section>
  );
}
