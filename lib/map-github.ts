// GitHub link → map. Shared by the API route and the terminal commands.
import { buildRepoMap } from "./analyze.ts";
import { fetchGitHubRepo, type FetchedRepo, type RepoRef } from "./github.ts";
import { nodeParser } from "./parser-node.ts";
import type { RepoMap } from "./types.ts";

/** Time for downloading and reading together. Vercel gives us a minute in total. */
const TOTAL_MS = process.env.VERCEL ? 40_000 : Infinity;
const READING_MS = { least: 5_000, most: 25_000 };

/** `newest`: whether this is the main branch as it is now (see github.ts). */
export async function mapGitHubRepo(ref: RepoRef, newest?: boolean): Promise<{ map: RepoMap; repo: FetchedRepo }> {
  const start = Date.now();
  const repo = await fetchGitHubRepo(ref, newest);
  const { owner, name, commit, files, skipped, tooMany, leftOut, keptOut, codes } = repo;
  const left = TOTAL_MS - (Date.now() - start);
  const map = await buildRepoMap(
    { repo: { source: "github", owner, name, ref: repo.ref, commit, url: `https://github.com/${owner}/${name}` }, files, skipped, tooMany, leftOut, keptOut, codes },
    nodeParser,
    Math.min(READING_MS.most, Math.max(READING_MS.least, left)),
  );
  return { map, repo };
}
