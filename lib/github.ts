// Downloads a public GitHub repo as one .tar.gz and returns its text files.
import { readTarGz } from "./tar.ts";
import { LIMITS, shouldSkip, toSourceFiles } from "./files.ts";
import type { SourceFile } from "./types.ts";

export interface RepoRef {
  owner: string;
  name: string;
  /** Branch, tag or commit. Empty means the repo's default branch. */
  ref: string;
}

/**
 * Accepts "https://github.com/owner/repo", ".../tree/branch", "github.com/owner/repo.git"
 * or just "owner/repo".
 */
export function parseGitHubUrl(input: string): RepoRef {
  const text = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const short = /^([\w.-]+)\/([\w.-]+)$/.exec(text);
  if (short) return { owner: short[1], name: short[2], ref: "" };

  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)(?:\/tree\/(.+))?$/i.exec(text);
  if (!m) throw new Error("That doesn't look like a GitHub repo link. Try https://github.com/owner/repo");
  return { owner: m[1], name: m[2], ref: m[3] ? decodeURIComponent(m[3]) : "" };
}

export interface FetchedRepo extends RepoRef {
  commit?: string;
  files: SourceFile[];
  skipped: number;
  truncated: boolean;
}

export async function fetchGitHubRepo(repo: RepoRef, token = process.env.GITHUB_TOKEN): Promise<FetchedRepo> {
  const refPart = repo.ref ? `/${encodeURIComponent(repo.ref)}` : "";
  const url = `https://api.github.com/repos/${repo.owner}/${repo.name}/tarball${refPart}`;
  const headers: Record<string, string> = {
    "User-Agent": "RepoAtlas",
    Accept: "application/vnd.github+json",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { headers, redirect: "follow" });
  if (res.status === 404) throw new Error(`Couldn't find ${repo.owner}/${repo.name}. Check the link, and that the repo is public.`);
  if (res.status === 403 || res.status === 429) {
    throw new Error("GitHub's download limit was reached. Wait a bit, or add a GITHUB_TOKEN to .env.local.");
  }
  if (!res.ok) throw new Error(`GitHub answered ${res.status} ${res.statusText}.`);

  const size = Number(res.headers.get("content-length") || 0);
  if (size > LIMITS.maxArchiveBytes) throw new Error("This repo is too big for RepoAtlas right now.");
  const gz = Buffer.from(await res.arrayBuffer());
  if (gz.length > LIMITS.maxArchiveBytes) throw new Error("This repo is too big for RepoAtlas right now.");

  const { entries, comment } = readTarGz(gz, {
    stripFirstFolder: true,
    keep: (path, size) => !shouldSkip(path, size),
  });
  const { files, skipped, truncated } = toSourceFiles(entries);
  const commit = comment && /^[0-9a-f]{40}$/.test(comment.trim()) ? comment.trim() : undefined;
  return { ...repo, ref: repo.ref || "default branch", commit, files, skipped, truncated };
}
