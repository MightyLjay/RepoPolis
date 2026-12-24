// Downloads a public GitHub repo as one .tar.gz and returns its text files.
import { readTarGz } from "./tar.ts";
import { FIRST_BYTES, LIMITS, looksBinary, mediaKind, skipsFile, toSourceFiles, type LeftOut, type RawFile } from "./files.ts";
import { chooseFiles, type Found } from "./folders.ts";
import { possibleRefs, type RepoRef } from "./github-url.ts";
import { Problem } from "./problem.ts";
import type { SourceFile } from "./types.ts";

export { parseGitHubUrl, possibleRefs, type RepoRef } from "./github-url.ts";

export interface FetchedRepo extends RepoRef {
  commit?: string;
  files: SourceFile[];
  skipped: number;
  tooMany: number;
  leftOut: LeftOut[];
}

/** Vercel stops us after a minute, so there we give up in time to say why. A home connection can be slow. */
const DOWNLOAD_MS = process.env.VERCEL ? 35_000 : 300_000;

function download({ owner, name }: RepoRef, ref: string, signal: AbortSignal, token?: string): Promise<Response> {
  const safeRef = ref.split("/").map(encodeURIComponent).join("/");
  // The API allows about 60 downloads an hour per address, and Vercel sites share addresses.
  // codeload is where the API sends you anyway and has no such limit, so use it without a token.
  const url = token
    ? `https://api.github.com/repos/${owner}/${name}/tarball${safeRef && `/${safeRef}`}`
    : `https://codeload.github.com/${owner}/${name}/tar.gz/${safeRef || "HEAD"}`;
  const headers: Record<string, string> = { "User-Agent": "RepoPolis" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { headers, redirect: "follow", signal });
}

/** GitHub doesn't say how big a download will be, so count while it arrives and stop at the limit. */
async function readUpTo(res: Response, most: number): Promise<Buffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving this loop early also stops the download.
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > most) throw new Problem("This repo is too big for RepoPolis right now.", 422);
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function downloadRepo(repo: RepoRef, token?: string): Promise<{ ref: string; gz: Buffer }> {
  const signal = AbortSignal.timeout(DOWNLOAD_MS);
  try {
    let res!: Response;
    let ref = "";
    for (ref of possibleRefs(repo.ref)) {
      res = await download(repo, ref, signal, token);
      if (res.status !== 404) break;
    }
    if (res.status === 404) throw new Problem(`Couldn't find ${repo.owner}/${repo.name}. Check the link, and that the repo is public.`, 404);
    if (res.status === 403 || res.status === 429) throw new Problem("GitHub is limiting downloads right now. Wait a few minutes, then try again.", 503);
    if (!res.ok) throw new Problem(`GitHub had a problem sending ${repo.owner}/${repo.name} (${res.status}). Try again in a moment.`, 502);
    return { ref, gz: await readUpTo(res, LIMITS.maxArchiveBytes) };
  } catch (err) {
    if (signal.aborted) throw new Problem("Downloading this repo from GitHub took too long. Try again in a moment.", 504);
    if (err instanceof TypeError) throw new Problem("GitHub couldn't be reached. Try again in a moment.", 502); // what fetch throws without a connection
    throw err;
  }
}

/** `token` raises GitHub's limits. Never use one that can read private repos: any visitor could map those. */
export async function fetchGitHubRepo(repo: RepoRef, token = process.env.GITHUB_TOKEN): Promise<FetchedRepo> {
  const { ref, gz } = await downloadRepo(repo, token);

  // Go through the archive twice. First only the names and the start of each file, to choose what goes on the map.
  // Then the files we chose. This way a repo of 600 MB never sits in memory as a whole.
  const list: Found[] = [];
  const unread = (path: string, size: number) => skipsFile(path, size) || mediaKind(path) !== undefined;
  const { commit } = await readTarGz(gz, {
    want: (path, size) => (unread(path, size) ? 0 : FIRST_BYTES),
    found: (path, size, start) => list.push({ path, size, binary: looksBinary(start) }),
  });
  const { files: chosen, ...rest } = chooseFiles(list, true);

  const wanted = new Set(chosen.filter((f) => !mediaKind(f.path)).map((f) => f.path));
  const entries: RawFile[] = chosen.filter((f) => mediaKind(f.path)).map((f) => ({ path: f.path, size: f.size, data: new Uint8Array() }));
  await readTarGz(gz, {
    want: (path, size) => (wanted.has(path) ? size : 0),
    found: (path, size, data) => wanted.delete(path) && entries.push({ path, size, data: Buffer.from(data) }),
  });
  const { files } = toSourceFiles(entries);
  // Only lockfiles, binary files or files too big to read. An empty city wouldn't say why.
  if (!files.length) throw new Problem(`There's nothing to map in ${repo.owner}/${repo.name}. It has no code, web pages or pictures that RepoPolis can read.`, 422);
  return { ...repo, ref: ref || "default branch", commit, files, ...rest };
}
