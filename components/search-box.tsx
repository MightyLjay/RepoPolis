"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { searchMap, type SearchHit } from "../lib/search.ts";
import type { RepoMap } from "../lib/types.ts";
import { nameOfFile } from "../lib/words.ts";

interface Props {
  map: RepoMap;
  busy: boolean;
  onGo: (hit: SearchHit) => void;
  onAsk: (question: string) => void;
}

/** One box for both jobs: type a name to go there, or a question to have it answered. */
export function SearchBox({ map, busy, onGo, onAsk }: Props) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const hits = useMemo(() => searchMap(map, text, 7), [map, text]);
  const question = text.trim();
  // Several words or a question mark is a question. One word is most likely a name.
  const looksAsked = /\s|\?/.test(question);
  const options = question ? (looksAsked ? [null, ...hits] : [...hits, null]) : [];

  // "/" jumps to the search box, like on GitHub.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, dialog");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const choose = (option: SearchHit | null) => {
    setOpen(false);
    input.current?.blur();
    if (option) {
      setText("");
      onGo(option);
    } else if (question) onAsk(question);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (options.length ? (i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length : 0));
    } else if (e.key === "Enter" && options.length) {
      e.preventDefault();
      choose(options[Math.min(active, options.length - 1)]);
    } else if (e.key === "Escape") {
      setOpen(false);
      input.current?.blur();
    }
  };

  return (
    <div className="search-box">
      <input
        ref={input}
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && options.length ? `${listId}-${active}` : undefined}
        aria-label="Ask a question, or search files and functions"
        placeholder="Ask how something works, or find a file"
        value={text}
        disabled={busy}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {open && options.length > 0 && (
        <ul id={listId} role="listbox" className="hits">
          {options.map((hit, i) => (
            <li
              key={hit ? `${hit.kind}:${hit.path}:${hit.title}:${hit.line ?? ""}` : "ask"}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setActive(i)}
              // Pressing would move focus out of the box and close the list before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(hit)}
            >
              {hit ? (
                <>
                  <span className={`hit-kind hit-${hit.kind}`} aria-hidden />
                  <strong>{hit.title}</strong>
                  <span className="path">{hit.kind === "function" ? nameOfFile(hit.path) : hit.path}</span>
                </>
              ) : (
                <>
                  <span className="hit-kind hit-ask" aria-hidden />
                  <strong>Ask</strong>
                  <span className="hit-question">{question}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
