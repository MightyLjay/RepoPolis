// Understands links to GitHub repos. Kept apart from the download code so the browser can use it too.
import { Problem } from "./problem.ts";

export interface RepoRef {
  owner: string;
  name: string;
  /** Branch, tag or commit. Empty means the repo's default branch. */
  ref: string;
}

/** No real link comes near this. A longer one is made to cause trouble. */
const LONGEST = 2000;
/** Short enough for one line on the start page, also on a phone. */
const BAD_LINK = "Use a link like github.com/owner/repo";

/**
 * Accepts "owner/repo" or any link copied from a repo's pages, such as its home page,
 * a branch, a folder, a file or an issue. Folder and file links map the whole repo.
 */
export function parseGitHubUrl(input: string): RepoRef {
  if (input.length > LONGEST) throw new Problem(BAD_LINK, 400);
  const text = input.trim().split(/[?#]/)[0].replace(/\/+$/, "");
  // Owner names can't contain dots, so "github.com/owner" isn't mistaken for "owner/repo".
  const m =
    /^([\w-]+)\/([\w.-]+)$/.exec(text) ??
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+)(?:\/(.+))?$/i.exec(text);
  if (!m) throw new Problem(BAD_LINK, 400);

  const name = m[2].replace(/\.git$/, "");
  let ref = "";
  try {
    ref = decodeURIComponent(/^(?:tree|blob|blame|raw|edit|commits?)\/(.+)$/.exec(m[3] ?? "")?.[1] ?? "");
  } catch {
    throw new Problem(BAD_LINK, 400);
  }
  ref = ref.replace(/^refs\/(heads|tags)\//, ""); // GitHub's newer links say "tree/refs/heads/main"
  // ".." would change which address we download from, and it's never part of a real name.
  if (/^\.*$/.test(name) || ref.split("/").some((part) => /^\.*$/.test(part) && ref)) throw new Problem(BAD_LINK, 400);
  return { owner: m[1], name, ref };
}

/**
 * "tree/main/source" could mean the branch "main/source" or the folder "source" on "main".
 * The link doesn't say which, so try "main" first, then "main/source". Git doesn't allow
 * both branches to exist, so the first one found is the right one.
 */
export function possibleRefs(ref: string): string[] {
  if (!ref) return [""];
  const parts = ref.split("/").slice(0, 12); // nobody puts more slashes in a branch name
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}
