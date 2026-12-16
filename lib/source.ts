// Where the text of a file comes from when someone clicks "Show code". The map itself doesn't
// contain any code, which keeps it small.
import { parseGitHubUrl } from "./github-url.ts";
import type { RepoMap } from "./types.ts";

export interface ProjectSource {
  /** "folder" means the files are on this computer and must not leave it without permission. */
  kind: "github" | "folder";
  read: (path: string) => Promise<string>;
}

/** Files of a public repo, straight from GitHub to the browser. Our server isn't involved. */
export function gitHubSource(repo: RepoMap["repo"]): ProjectSource {
  return {
    kind: "github",
    read: async (path) => {
      const res = await fetch(rawFileUrl(repo, path)).catch(() => null);
      if (!res?.ok) throw new Error("GitHub didn't send this file. Check your connection and try again.");
      return res.text();
    },
  };
}

export function rawFileUrl({ owner, name, commit, ref }: RepoMap["repo"], path: string): string {
  // Each part is escaped on its own, because "/" has to stay but "#" and "?" may be in a file name.
  return `https://raw.githubusercontent.com/${owner}/${name}/${commit ?? ref}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The folder someone picked, kept in memory while the page is open. Reloading the page forgets it. */
export interface OpenFolder {
  map: RepoMap;
  source: ProjectSource;
}

let open: OpenFolder | null = null;

export function rememberFolder(map: RepoMap, files: { path: string; file: File }[]): void {
  const byPath = new Map(files.map((f) => [f.path, f.file]));
  open = {
    map,
    source: {
      kind: "folder",
      read: async (path) => {
        const file = byPath.get(path);
        if (!file) throw new Error("This file isn't in the folder anymore.");
        return file.text().catch(() => {
          throw new Error("This file was changed or removed after the map was made. Pick the folder again.");
        });
      },
    },
  };
}

export const openFolder = () => open;

/** This app's own code. The start page shows it as a city. */
export const OWN_REPO = "MightyLjay/RepoPolis";

/** The page of a repo inside the app: "pallets/flask" → "/pallets/flask", with the branch if there is one. */
export function cityPath(link: string): string {
  const { owner, name, ref } = parseGitHubUrl(link);
  return `/${owner}/${name}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`;
}
