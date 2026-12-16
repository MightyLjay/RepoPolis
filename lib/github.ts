// Downloads a public GitHub repo as one .tar.gz and returns its text files.
import { readTarGz } from "./tar.ts";
import { LIMITS, canBeLinked, folderRule, isOnlyABuild, shouldSkip, toSourceFiles, type LeftOut } from "./files.ts";
import { possibleRefs, type RepoRef } from "./github-url.ts";
import type { SourceFile } from "./types.ts";

export { parseGitHubUrl, possibleRefs, type RepoRef } from "./github-url.ts";

export interface FetchedRepo extends RepoRef {
  commit?: string;
  files: SourceFile[];
  skipped: number;
  truncated: boolean;
  leftOut: LeftOut[];
}

function download({ owner, name }: RepoRef, ref: string, token?: string): Promise<Response> {
  const safeRef = ref.split("/").map(encodeURIComponent).join("/");
  // The API allows about 60 downloads an hour per address, and Vercel sites share addresses.
  // codeload is where the API sends you anyway and has no such limit, so use it without a token.
  const url = token
    ? `https://api.github.com/repos/${owner}/${name}/tarball${safeRef && `/${safeRef}`}`
    : `https://codeload.github.com/${owner}/${name}/tar.gz/${safeRef || "HEAD"}`;
  const headers: Record<string, string> = { "User-Agent": "RepoAtlas" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { headers, redirect: "follow" });
}

/** GitHub doesn't say how big a download will be, so count while it arrives and stop at the limit. */
async function readUpTo(res: Response, most: number): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving this loop early also stops the download.
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > most) throw new Error("This repo is too big for RepoAtlas right now.");
    parts.push(part);
  }
  return Buffer.concat(parts);
}

export async function fetchGitHubRepo(repo: RepoRef, token = process.env.GITHUB_TOKEN): Promise<FetchedRepo> {
  let res!: Response;
  let ref = "";
  for (ref of possibleRefs(repo.ref)) {
    res = await download(repo, ref, token);
    if (res.status !== 404) break;
  }
  if (res.status === 404) throw new Error(`Couldn't find ${repo.owner}/${repo.name}. Check the link, and that the repo is public.`);
  if (res.status === 403 || res.status === 429) throw new Error("GitHub is limiting downloads right now. Wait a few minutes, then try again.");
  if (!res.ok) throw new Error(`GitHub answered ${res.status} ${res.statusText}.`);

  const gz = await readUpTo(res, LIMITS.maxArchiveBytes);

  const unpack = (built: boolean) => {
    const leftOut: LeftOut[] = [];
    const keep = (path: string, size: number) => {
      if (!shouldSkip(path, size, built)) return true;
      if (canBeLinked(path) && folderRule(path) !== "never" && leftOut.length < LIMITS.maxLeftOut) leftOut.push({ path, size });
      return false;
    };
    const { entries, comment } = readTarGz(gz, { stripFirstFolder: true, keep });
    return { ...toSourceFiles(entries, built), leftOut, comment };
  };
  let repoFiles = unpack(false);
  if (isOnlyABuild(repoFiles.files, repoFiles.leftOut)) repoFiles = unpack(true);
  const { comment, ...found } = repoFiles;
  const commit = comment && /^[0-9a-f]{40}$/.test(comment.trim()) ? comment.trim() : undefined;
  return { ...repo, ref: ref || "default branch", commit, ...found };
}
