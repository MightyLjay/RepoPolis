// GitHub link → map. Shared by the API route and the terminal commands.
import { buildRepoMap } from "./analyze.ts";
import { fetchGitHubRepo, type FetchedRepo, type RepoRef } from "./github.ts";
import { nodeParser } from "./parser-node.ts";
import type { RepoMap } from "./types.ts";

export async function mapGitHubRepo(ref: RepoRef): Promise<{ map: RepoMap; repo: FetchedRepo }> {
  const repo = await fetchGitHubRepo(ref);
  const { owner, name, commit, files, skipped, truncated, leftOut } = repo;
  const map = await buildRepoMap(
    { repo: { source: "github", owner, name, ref: repo.ref, commit, url: `https://github.com/${owner}/${name}` }, files, skipped, truncated, leftOut },
    nodeParser,
  );
  return { map, repo };
}
