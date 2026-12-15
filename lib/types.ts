// The map data RepoAtlas builds from a repo. The 3D city (weeks 4–7) and the AI layer
// (weeks 8–10) both read this shape, so keep it stable and add fields rather than rename them.

/** How a file's imports were found. "estimated" parts of the map come from regex. */
export type ParsedBy = "tree-sitter" | "regex" | "none";

export interface RepoFile {
  /** Path inside the repo, always with forward slashes, e.g. "src/app/page.tsx". */
  path: string;
  /** Language id, e.g. "typescript", "python", or "other". */
  language: string;
  /** Number of lines. Building height in the city. */
  lines: number;
  bytes: number;
  /** Which district (neighbourhood) the file belongs to. */
  district: string;
  parsedBy: ParsedBy;
  /** Import strings exactly as written in the code, e.g. "./utils" or "react". */
  imports: string[];
  /** Outside packages this file uses, e.g. "react", "numpy". */
  external: string[];
  /** How many files in the repo import this one. Busy roads lead here. */
  importedBy: number;
}

export interface Edge {
  from: string;
  /** A file path, or a folder path when kind is "folder" (Go, Java wildcards, C#). */
  to: string;
  kind: "file" | "folder";
}

export interface District {
  /** Folder path that defines the district, e.g. "src/components", or "(root)". */
  path: string;
  /** Plain-English name. Empty for now: the AI layer fills it in weeks 8–10. */
  label: string;
  files: number;
  lines: number;
  /** Languages in this district with their file counts, biggest first. */
  languages: Record<string, number>;
}

export interface RepoMap {
  version: 1;
  repo: {
    source: "github" | "local";
    owner?: string;
    name: string;
    ref: string;
    /** Commit SHA when known. Use it as the cache key: same SHA, same map. */
    commit?: string;
    url?: string;
  };
  generatedAt: string;
  stats: {
    files: number;
    parsedFiles: number;
    estimatedFiles: number;
    skippedFiles: number;
    edges: number;
    lines: number;
    languages: Record<string, number>;
    /** True when the repo was bigger than the limits and only part of it is mapped. */
    truncated: boolean;
    parserNote?: string;
  };
  districts: District[];
  files: RepoFile[];
  edges: Edge[];
}

/** A text file pulled out of the repo, before analysis. */
export interface SourceFile {
  path: string;
  content: string;
  bytes: number;
}
