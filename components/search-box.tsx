"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { suggestQuestions } from "../lib/local-answer.ts";
import { searchMap, type SearchHit } from "../lib/search.ts";
import { LIMITS } from "../lib/tour.ts";
import type { RepoMap } from "../lib/types.ts";
import { nameOfFile } from "../lib/words.ts";

interface Props {
  map: RepoMap;
  onGo: (hit: SearchHit) => void;
  onAsk: (question: string) => void;
  /** Left out when the project has nothing to tour. */
  onTour?: () => void;
}

type Option = { kind: "hit"; hit: SearchHit } | { kind: "ask"; question: string } | { kind: "tour" };

/** One box for both jobs: type a name to go there, or a question to have it answered. */
export function SearchBox({ map, onGo, onAsk, onTour }: Props) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const hits = useMemo(() => searchMap(map, text, 7).map((hit): Option => ({ kind: "hit", hit })), [map, text]);
  const canTour = !!onTour;
  const ideas = useMemo((): Option[] => [...(canTour ? [{ kind: "tour" } as const] : []), ...suggestQuestions(map).map((question): Option => ({ kind: "ask", question }))], [map, canTour]);
  const question = text.trim();
  // Several words or a question mark is a question. One word is most likely a name.
  const looksAsked = /\s|\?/.test(question);
  const asked: Option = { kind: "ask", question };
  const options = !question ? ideas : looksAsked ? [asked, ...hits] : [...hits, asked];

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

  const choose = (option: Option) => {
    setOpen(false);
    input.current?.blur();
    setText("");
    setActive(0);
    if (option.kind === "hit") onGo(option.hit);
    else if (option.kind === "ask") onAsk(option.question);
    else onTour?.();
  };

  // With more results than fit, the marked one could be out of sight.
  const list = useRef<HTMLUListElement>(null);
  // The braces matter: newer browsers return a promise here, and React would take it for a clean-up function.
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const onKeyDown = (e: KeyboardEvent) => {
    // In Japanese and Chinese, Enter also picks the word that's being typed.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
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
        aria-autocomplete="list"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && options.length ? `${listId}-${active}` : undefined}
        aria-label="Ask a question, or search files and functions"
        placeholder="Ask how something works, or find a file"
        value={text}
        maxLength={LIMITS.question}
        autoComplete="off"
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
        <ul ref={list} id={listId} role="listbox" className="hits">
          {options.map((option, i) => (
            <li
              key={option.kind === "hit" ? `${option.hit.kind}:${option.hit.path}:${option.hit.title}:${option.hit.line ?? ""}` : option.kind === "ask" ? `ask:${option.question}` : "tour"}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerMove={() => setActive(i)}
              // Pressing would move focus out of the box and close the list before the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(option)}
            >
              {option.kind === "hit" ? (
                <>
                  <span className={`hit-kind hit-${option.hit.kind}`} aria-hidden />
                  <strong>{option.hit.title}</strong>
                  <span className="path">{option.hit.kind === "function" ? nameOfFile(option.hit.path) : option.hit.path}</span>
                </>
              ) : (
                <>
                  <span className="hit-kind hit-ask" aria-hidden />
                  <strong>{option.kind === "tour" ? "Take a first tour" : "Ask"}</strong>
                  {option.kind === "ask" && <span className="hit-question">{option.question}</span>}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
