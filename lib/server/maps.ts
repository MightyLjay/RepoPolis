// Gets the map of a GitHub repo, from memory or Supabase when we made it before.
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { NotSent } from "../ai/context.ts";
import { findTip } from "../branches.ts";
import { mapGitHubRepo } from "../map-github.ts";
import type { RepoRef } from "../github-url.ts";
import { isProblem, Problem } from "../problem.ts";
import { rawFileUrl } from "../source.ts";
import type { RepoMap } from "../types.ts";
import { cached, LeftEarly, load, recall, remember, save } from "./cache.ts";

// Raise this when the map data changes shape or gets better, so old saved maps aren't used. A test in
// tests/saved-maps.test.ts fails when you forget.
const VERSION = 17;
const MINUTES = 1 / 60; // in hours
/** The status of a Problem with the repo itself, which trying again can't solve. */
const CANT_BE_MAPPED = 422;
const isCommit = (ref: string) => /^[0-9a-f]{40}$/.test(ref);

/** A commit never changes, so its map is kept for good. Unless it was made in a hurry: next time may go better. */
const worthKeeping = (map: RepoMap) => !map.repo.unsure && !map.stats.hurried;

/** GitHub doesn't care about capitals in the name of a repo. In a branch they do matter. */
const nameOf = ({ owner, name }: RepoRef) => `${owner}/${name}`.toLowerCase();
export const mapKey = (repo: RepoRef, commit: string) => `map:${VERSION}:${nameOf(repo)}@${commit}`;
/** Saved for every commit that we once found on a branch or tag. */
export const officialKey = (repo: RepoRef, commit: string) => `official:${nameOf(repo)}@${commit}`;

/**
 * `beforeMaking` runs when there's no saved map. It can refuse by throwing an error.
 * `leaving` is the visitor's request: when they leave while the map waits its turn, it isn't made for them.
 */
export async function getMap(repo: RepoRef, beforeMaking: () => void = () => {}, leaving?: AbortSignal): Promise<RepoMap> {
  // `gone` ends when everyone waiting for this map has left.
  const makeMap = async (from: RepoRef, about: Partial<RepoMap["repo"]>, gone: AbortSignal): Promise<RepoMap> => {
    // Too big, or nothing to map. That can't change for a commit, so don't download it all again to say the same.
    const refusal = `refused:${nameOf(from)}@${from.ref}`;
    const why = recall(refusal);
    if (typeof why === "string") throw new Problem(why, CANT_BE_MAPPED);
    // In this order, with nothing to wait for in between: a visitor who is told to come back hasn't used up a map.
    refuseWhenFull();
    beforeMaking();
    const { map } = await inTurn(() => mapGitHubRepo(from, !repo.ref), gone).catch((err) => {
      if (isCommit(from.ref) && isProblem(err) && err.status === CANT_BE_MAPPED) remember(refusal, err.message, 24);
      throw err;
    });
    return { ...map, repo: { ...map.repo, ...about } };
  };

  if (isCommit(repo.ref)) {
    return cached(mapKey(repo, repo.ref), async (gone) => {
      const official = (await findTip(repo))?.official || !!(await load(officialKey(repo, repo.ref)));
      return makeMap(repo, { unsure: !official }, gone);
    }, { hours: 1, store: worthKeeping, leaving });
  }

  // A branch moves on, so ask where it is. The answer is remembered just long enough for one visit.
  const tip = await cached(`tip:${nameOf(repo)}@${repo.ref}`, () => findTip(repo), { hours: 2 * MINUTES, store: false });
  if (!tip?.commit) {
    const unsure = /^[0-9a-f]{7,39}$/.test(repo.ref.split("/")[0]); // it can be a short commit number
    // Keyed by what was found, without the folder after it, so "abc1234/src" and "abc1234/docs" share one download.
    const ref = tip?.ref ?? repo.ref;
    return cached(`branch:${nameOf(repo)}@${ref}`, (gone) => makeMap({ ...repo, ref }, { unsure }, gone), { hours: 10 * MINUTES, store: false, leaving });
  }
  const { commit, ref } = tip;
  if (ref === commit) return getMap({ ...repo, ref }, beforeMaking, leaving); // a link to a file or folder at one commit
  const map = await cached(mapKey(repo, commit), async (gone) => {
    const made = await makeMap({ ...repo, ref: commit }, { ref }, gone);
    await save(officialKey(repo, commit), true);
    return made;
  }, { hours: 1, store: worthKeeping, leaving });
  // The same commit can be on several branches, or came from a link to that commit.
  return { ...map, repo: { ...map.repo, ref, unsure: undefined } };
}

// Every project takes memory while it's being read, so a busy server does a few at a time. The others wait,
// but not too many: each one waiting is a visitor looking at a loading screen.
const AT_ONCE = 3;
const MOST_WAITING = 10;
const shared = globalThis as { repoPolisTurns?: { busy: number; waiting: (() => void)[] } };
const turns = (shared.repoPolisTurns ??= { busy: 0, waiting: [] });

function refuseWhenFull(): void {
  if (turns.busy >= AT_ONCE && turns.waiting.length >= MOST_WAITING) throw new Problem("RepoPolis is busy making other maps. Try again in a minute.", 503);
}

async function inTurn<T>(work: () => Promise<T>, leaving?: AbortSignal): Promise<T> {
  if (leaving?.aborted) throw new LeftEarly();
  refuseWhenFull();
  if (turns.busy < AT_ONCE) turns.busy++;
  else {
    await new Promise<void>((go, stop) => {
      const turn = () => {
        leaving?.removeEventListener("abort", leave);
        go();
      };
      // Out of the line straight away, so the visitors behind move up.
      const leave = () => {
        const place = turns.waiting.indexOf(turn);
        if (place < 0) return; // its turn has come already
        turns.waiting.splice(place, 1);
        stop(new LeftEarly());
      };
      turns.waiting.push(turn);
      leaving?.addEventListener("abort", leave, { once: true });
    });
  }
  try {
    return await work();
  } finally {
    const next = turns.waiting.shift();
    if (next) next(); // hands over its place
    else turns.busy--;
  }
}

const gzipped = promisify(gzip);
// The copies of one map that getMap makes for each branch name all share its list of files. So the zips are kept
// with that list, and go when the map leaves memory.
const zips = new WeakMap<RepoMap["files"], Map<string, Promise<Uint8Array<ArrayBuffer>>>>();
// Nearly every map is opened by one or two names. A repo can have hundreds at one commit, so only the last few are kept.
const MOST_NAMES = 4;

/** The map as a .gz for the page. Zipped once for each name it's opened by, not on every visit. */
export function zippedMap(map: RepoMap): Promise<Uint8Array<ArrayBuffer>> {
  const byName = zips.get(map.files) ?? new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
  zips.set(map.files, byName);
  const name = JSON.stringify(map.repo);
  let zip = byName.get(name);
  if (!zip) {
    zip = gzipped(JSON.stringify(map)).then((bytes) => new Uint8Array(bytes));
    zip.catch(() => byName.delete(name));
  }
  byName.delete(name); // and back in at the end, so the name used longest ago goes first
  byName.set(name, zip);
  if (byName.size > MOST_NAMES) byName.delete(byName.keys().next().value!);
  return zip;
}

/** Reads one file of a public repo from GitHub. Only for paths that are on the map. */
export async function readRepoFile(map: RepoMap, path: string): Promise<string> {
  if (!map.files.some((f) => f.path === path)) throw new NotSent("This file isn't on the map.");
  return cached(`file:${map.repo.owner}/${map.repo.name}@${map.repo.commit}:${path}`, async () => {
    const res = await fetch(rawFileUrl(map.repo, path), { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new NotSent("GitHub didn't send this file. Try again in a moment.", 502);
    return (await res.text()).slice(0, 200_000);
  }, { hours: 1, store: false });
}
