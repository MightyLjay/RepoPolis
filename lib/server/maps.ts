// Gets the map of a GitHub repo, from memory or Supabase when we made it before.
import { mapGitHubRepo } from "../map-github.ts";
import type { RepoRef } from "../github-url.ts";
import { rawFileUrl } from "../source.ts";
import type { RepoMap } from "../types.ts";
import { cached, load, remember, save } from "./cache.ts";

// Raise this when the map data changes shape, so old saved maps aren't used.
const VERSION = 3;
const keyOf = (owner: string, name: string, ref: string) => `map:${VERSION}:${owner}/${name}@${ref}`.toLowerCase();
const isCommit = (ref?: string): ref is string => !!ref && /^[0-9a-f]{40}$/.test(ref);

export function getMap(ref: RepoRef): Promise<RepoMap> {
  // A branch moves, so it's remembered for an hour only. Its commit never changes, and is saved for good.
  return cached(keyOf(ref.owner, ref.name, ref.ref ?? ""), async () => {
    if (isCommit(ref.ref)) {
      const saved = await load(keyOf(ref.owner, ref.name, ref.ref));
      if (saved) return saved as RepoMap;
    }
    const { map } = await mapGitHubRepo(ref);
    const { owner, name, commit } = map.repo;
    if (owner && isCommit(commit)) {
      remember(keyOf(owner, name, commit), map, 1); // questions ask for the map by its commit
      await save(keyOf(owner, name, commit), map);
    }
    return map;
  }, { hours: 1, store: false });
}

/** Reads one file of a public repo from GitHub. Only for paths that are on the map. */
export async function readRepoFile(map: RepoMap, path: string): Promise<string> {
  if (!map.files.some((f) => f.path === path)) throw new Error("This file isn't on the map.");
  return cached(`file:${map.repo.owner}/${map.repo.name}@${map.repo.commit}:${path}`, async () => {
    const res = await fetch(rawFileUrl(map.repo, path), { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error("GitHub didn't send this file. Try again in a moment.");
    return (await res.text()).slice(0, 200_000);
  }, { hours: 1, store: false });
}
