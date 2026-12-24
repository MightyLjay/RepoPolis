// Asks GitHub which commit a branch or tag is at right now. It's the same question "git" asks before it
// downloads anything. The answer comes in a fraction of a second, so when we mapped that commit before,
// there's nothing to download. It has no hourly limit, unlike GitHub's normal API.
import { possibleRefs, type RepoRef } from "./github-url.ts";
import { Problem } from "./problem.ts";

export interface Tip {
  /** Undefined when the link's branch looks like the start of a commit number, which only a download can check. */
  commit?: string;
  /** The branch or tag it was found by, like "main". */
  ref: string;
  /** False for a link to a commit that isn't the newest one of the main branch: it may come from a copy of the repo. */
  official: boolean;
}

// Git sends lines that start with their own length, as four hex digits.
const line = (text: string) => (text.length + 4).toString(16).padStart(4, "0") + text;

/** Undefined when GitHub doesn't answer this question. Then the download has to find out. */
export async function findTip(repo: RepoRef, ask: typeof fetch = fetch): Promise<Tip | undefined> {
  const names = possibleRefs(repo.ref);
  const wanted = ["HEAD", ...(repo.ref ? names.flatMap((name) => [`refs/heads/${name}`, `refs/tags/${name}`]) : [])];
  const body = `${line("command=ls-refs\n")}0001${line("peel\n")}${line("symrefs\n")}${wanted.map((ref) => line(`ref-prefix ${ref}\n`)).join("")}0000`;

  let text: string;
  try {
    const res = await ask(`https://github.com/${repo.owner}/${repo.name}.git/git-upload-pack`, {
      method: "POST",
      headers: { "Git-Protocol": "version=2", "Content-Type": "application/x-git-upload-pack-request", Accept: "application/x-git-upload-pack-result", "User-Agent": "RepoPolis" },
      body: new TextEncoder().encode(body),
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    // GitHub asks for a password when a repo is private, and says the same when it doesn't exist.
    if (res.status === 401 || res.status === 404) throw new NotFound(`Couldn't find ${repo.owner}/${repo.name}. Check the link, and that the repo is public.`);
    if (!res.ok) return undefined;
    text = await res.text();
  } catch (err) {
    if (err instanceof NotFound) throw err;
    return undefined;
  }

  // Each line: "<commit> refs/heads/main", with "peeled:<commit>" behind it for a tag that has a message of its own.
  const commits = new Map<string, string>();
  let main = "";
  for (const [, sha, ref, extra] of text.matchAll(/([0-9a-f]{40}) (\S+)([^\n]*)/g)) {
    commits.set(ref, /peeled:([0-9a-f]{40})/.exec(extra)?.[1] ?? sha);
    if (ref === "HEAD") main = /symref-target:refs\/heads\/(\S+)/.exec(extra)?.[1] ?? "default branch";
  }
  const head = commits.get("HEAD");
  if (!head && text.startsWith("0000")) throw new Problem(`${repo.owner}/${repo.name} is empty. There's no code in it yet.`, 422);
  if (!head) return undefined;
  if (!repo.ref) return { commit: head, ref: main, official: true };

  for (const name of names) {
    const commit = commits.get(`refs/heads/${name}`) ?? commits.get(`refs/tags/${name}`);
    if (commit) return { commit, ref: name, official: true };
  }
  // A link to one commit: "tree/<40 letters and digits>", or the short version of it.
  const first = names[0];
  if (/^[0-9a-f]{40}$/.test(first)) return { commit: first, ref: first, official: first === head };
  if (/^[0-9a-f]{7,39}$/.test(first)) return { ref: first, official: false };
  throw new NotFound(`${repo.owner}/${repo.name} has no branch or tag called "${first}".`);
}

export class NotFound extends Problem {
  constructor(message: string) {
    super(message, 404);
  }
}
