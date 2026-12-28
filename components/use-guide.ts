"use client";

// The city's guide: it names districts, says what files are for and answers questions. It uses AI when the
// site has a key (and, for a picked folder, when the visitor agreed). Otherwise it uses the map alone.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Explanation, Names, Purposes } from "../lib/ai/tasks.ts";
import { filesToExplain, nextToExplain } from "../lib/purpose.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import type { ProjectSource } from "../lib/source.ts";
import { checkAnswer, type Answer } from "../lib/tour.ts";
import type { RepoMap } from "../lib/types.ts";

export type Explained = { status: "busy" } | { status: "done"; data: Explanation } | { status: "failed"; error: string };

/** `asked` holds the parts the AI answered, 40 files each. */
export type ExplainedFolder = { asked: number[] } & ({ status: "busy" | "done" } | { status: "failed"; error: string });

export interface Guide {
  /** True when the site has an AI key. */
  ai: boolean;
  names: Names | null;
  /** The question being answered right now. */
  asking: string | null;
  answer: Answer | null;
  /** Why an answer came from a plain search although AI is available. */
  note: string;
  explained: Record<string, Explained>;
  /** What the AI says each file is for, for the folders it was asked about. */
  purposes: Record<string, string>;
  folders: Record<string, ExplainedFolder>;
  /** Set while the permission window is open. Call it with the visitor's choice. */
  permission: ((allowed: boolean) => void) | null;
  /** True when the visitor said no to AI for this folder and may change their mind. */
  declined: boolean;
  ask: (question: string) => Promise<void>;
  firstTour: () => void;
  show: (answer: Answer, note?: string) => void;
  explain: (path: string) => Promise<void>;
  /** Says what each file in a district or folder is for. Asked again, it goes on with the next files. */
  explainFolder: (folder: string) => Promise<void>;
  /** Opens the permission window again and, after a yes, answers the same question with AI. */
  askWithAi: () => void;
  close: () => void;
}

/** How long a question waits to hear whether there's an AI. After that, the map answers. */
const AI_KNOWN_MS = 8000;

export const FIRST_QUESTION = "How does this project work, from start to finish?";

export function useGuide(map: RepoMap, source: ProjectSource): Guide {
  const [ai, setAi] = useState<boolean | null>(null); // null until the server has said so
  const [names, setNames] = useState<Names | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [note, setNote] = useState("");
  const [explained, setExplained] = useState<Record<string, Explained>>({});
  const [purposes, setPurposes] = useState<Record<string, string>>({});
  const [folders, setFolders] = useState<Record<string, ExplainedFolder>>({});
  // Public repos need no permission. A folder does, once.
  const [allowed, setAllowed] = useState<boolean | null>(source.kind === "github" ? true : null);
  const [permission, setPermission] = useState<Guide["permission"]>(null);
  const turn = useRef(0); // only the newest question may show its answer
  const dropQuestion = useCallback(() => void turn.current++, []);
  const aiSoon = useRef<Promise<boolean>>(undefined); // the same, for a question that comes before that

  useEffect(() => {
    let current = true;
    aiSoon.current = fetch("/api/ai").then((r) => r.json()).then((r) => r.on === true).catch(() => false);
    aiSoon.current.then((on) => current && setAi(on));
    return () => {
      current = false;
      dropQuestion(); // one that still waits isn't sent for a page that's gone
    };
  }, [dropQuestion]);

  useEffect(() => {
    if (!ai || allowed !== true) return;
    let current = true;
    // If this fails, the folders simply keep their plain names.
    callAi<Names>("names", map, source, {}).then((result) => current && setNames(result), () => {});
    return () => { current = false; };
  }, [ai, allowed, map, source]);

  /**
   * Opens the permission window the first time, and remembers the choice for this folder.
   * `again` asks once more after a no. Use it only when the visitor clicked something that needs AI.
   */
  const mayUseAi = useCallback(async (again = false) => {
    if (allowed || (allowed === false && !again)) return allowed;
    const choice = await new Promise<boolean>((resolve) => setPermission(() => resolve));
    setPermission(null);
    setAllowed(choice);
    return choice;
  }, [allowed]);

  const ask = useCallback(async (question: string, byMap = () => answerBySearch(map, question), again = false) => {
    const mine = ++turn.current;
    if (ai === null) {
      // Say so right away, or the click seems to do nothing.
      setAnswer(null);
      setNote("");
      setAsking(question);
    }
    const on = ai ?? (await Promise.race([aiSoon.current, new Promise<false>((go) => setTimeout(go, AI_KNOWN_MS, false))]));
    if (mine !== turn.current) return;
    const withAi = on && (await mayUseAi(again));
    if (mine !== turn.current) return;
    setAnswer(null);
    setNote("");
    if (!withAi) {
      setAsking(null);
      setAnswer(byMap());
      return;
    }
    setAsking(question);
    let result: Answer | null = null;
    let problem = "";
    try {
      const paths = new Set(map.files.map((f) => f.path));
      result = checkAnswer(await callAi("ask", map, source, { question }), (path) => paths.has(path));
    } catch (err) {
      problem = (err as Error).message;
    }
    if (mine !== turn.current) return;
    setAsking(null);
    setAnswer(result ?? byMap());
    if (!result) setNote(`${problem || "The AI's answer couldn't be used."} Until then, here's what the map itself can tell.`);
  }, [ai, map, source, mayUseAi]);

  const explain = useCallback(async (path: string) => {
    if (!(await mayUseAi(true))) return;
    const set = (state: Explained) => setExplained((all) => ({ ...all, [path]: state }));
    set({ status: "busy" });
    try {
      set({ status: "done", data: await callAi<Explanation>("explain", map, source, { path }) });
    } catch (err) {
      set({ status: "failed", error: (err as Error).message });
    }
  }, [map, source, mayUseAi]);

  const explainFolder = useCallback(async (folder: string) => {
    const asked = folders[folder]?.asked ?? [];
    const next = nextToExplain(filesToExplain(map, folder), (path) => Object.hasOwn(purposes, path), asked);
    if (!next || !(await mayUseAi(true))) return;
    const set = (state: ExplainedFolder) => setFolders((all) => ({ ...all, [folder]: state }));
    set({ status: "busy", asked });
    try {
      const { files } = await callAi<Purposes>("purposes", map, source, { folder, part: next.part });
      setPurposes((all) => ({ ...all, ...files }));
      set({ status: "done", asked: [...asked, next.part] });
    } catch (err) {
      set({ status: "failed", error: (err as Error).message, asked });
    }
  }, [map, source, mayUseAi, folders, purposes]);

  return {
    ai: ai === true, names, asking, answer, note, explained, purposes, folders, permission,
    declined: ai === true && allowed === false,
    ask: (question) => ask(question),
    firstTour: () => void ask(FIRST_QUESTION, () => highlightsTour(map)),
    show: (ready, why = "") => { turn.current++; setAsking(null); setNote(why); setAnswer(ready); },
    explain,
    explainFolder,
    askWithAi: () => void (answer && ask(answer.question, () => answer, true)),
    close: () => { turn.current++; setAsking(null); setAnswer(null); setNote(""); },
  };
}

async function callAi<T>(task: "names" | "purposes" | "explain" | "ask", map: RepoMap, source: ProjectSource, input: { question?: string; path?: string; folder?: string; part?: number }): Promise<T> {
  const { owner, name, commit } = map.repo;
  let body: object;
  if (source.kind === "github" && owner && commit) {
    body = { repo: { owner, name, commit }, input }; // the server reads the public code itself
  } else {
    // Only loaded when it's needed. It picks the few parts to send and takes out passwords and keys.
    const { contextForFile, contextForNames, contextForPurposes, contextForQuestion } = await import("../lib/ai/context.ts");
    const context = task === "ask" ? contextForQuestion(map, input.question!, source.read)
      : task === "explain" ? contextForFile(map, input.path!, source.read)
      : task === "purposes" ? contextForPurposes(map, input.folder!, input.part!, source.read)
      : contextForNames(map, source.read);
    body = { context: await context, input };
  }
  const res = await fetch(`/api/${task}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new Error("Couldn't reach RepoPolis. Check your internet connection.");
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? "The AI took too long. Try again in a moment.");
  return data;
}
