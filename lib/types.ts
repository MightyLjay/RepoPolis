// The map data RepoPolis builds from a repo. The 3D city (weeks 4–7) and the AI layer
// (weeks 8–10) both read this shape, so keep it stable and add fields rather than rename them.

/** How a file was read. "estimated" parts of the map come from regex. "lines" is our own reader for Godot's language. */
export type ParsedBy = "tree-sitter" | "lines" | "regex" | "none";

/** "part" is a part of a web page, such as its header, a section or a form. */
export type SymbolKind = "function" | "class" | "method" | "type" | "part";

/** A named part of a file. In the city, the floors of its building. */
export interface CodeSymbol {
  name: string;
  kind: SymbolKind;
  /** First line, counted from 1. */
  line: number;
  /** How many lines it takes up. */
  lines: number;
  /** The class or type it belongs to, if any. */
  in?: string;
}

export interface RepoFile {
  /** Path inside the repo, always with forward slashes, e.g. "src/app/page.tsx". */
  path: string;
  /** Language id, e.g. "typescript" or "python", a kind of media ("image", "font", "video", "audio"), or "other". */
  language: string;
  /** Number of lines. Building height in the city. Always 0 for media. */
  lines: number;
  bytes: number;
  /** Which district (neighbourhood) the file belongs to. */
  district: string;
  parsedBy: ParsedBy;
  /** Import strings exactly as written in the code, e.g. "./utils" or "react". */
  imports: string[];
  /** Outside packages this file uses, e.g. "react", "numpy". */
  external: string[];
  /** How many files in the repo import, link to or show this one. Busy roads lead here. */
  importedBy: number;
  /** What its author wrote about it: the first sentence at the top of the file, or the title of a document. Missing when there's none. */
  about?: string;
  /** Only for a readme: the file with the first name of this project that its examples use. People who use a library start there. */
  begins?: string;
  /** Only for a readme: the file that its commands run most, such as "train.py" for "python train.py --fast". */
  runs?: string;
  /** Only for a readme: it gives the steps to install or run the project. */
  setsUp?: true;
  /** The toolkit that put this file in the new project, such as "Vite", when nobody wrote anything in it since. Known for readmes, tests and Flutter's own files. */
  starter?: string;
  /** Only for a scene of a game made with Unity or Godot: the game starts here, as its settings say. */
  opensGame?: true;
  /** Only in Python and Ruby: the file says itself what to do when someone runs it, with `if __name__ == "__main__":`. */
  starts?: true;
  /** Only in Rust, where tests often stand under the code that they try: this file holds tests of its own. */
  tests?: true;
  /** Only for JavaScript, where the name of the file doesn't always say it: it draws a part of the screen, with React or something like it. */
  draws?: true;
  /** What people see of this file when they use the program: a window on a computer, a screen on a phone, a part of one of those, or something in a game. */
  onScreen?: "window" | "screen" | "part" | "game";
  /**
   * Only for a site in plain PHP, where a file has no functions that say it: a page, a part that pages share, or something
   * that happens without a page. An "answer" gets what a page sends or asks. A "guard" stops visitors who aren't logged in.
   */
  web?: {
    is: "page" | "part" | "answer" | "connection" | "guard" | "exit" | "bundle";
    /** The page has a form, or the answer is for one. */
    form?: true;
    /** People log in here, with a name and a password. */
    login?: true;
    /** Tables of the database that it writes in. */
    saves?: { how: "adds to" | "changes" | "deletes from"; tables: string[] };
  };
  /** Tables of the database that a program writes in, by the SQL in its code. For a page in PHP it's in `web`. */
  saves?: NonNullable<RepoFile["web"]>["saves"];
  /** Code of a server that says itself which addresses it answers: `@GetMapping("/orders")`, `router.get("/orders", …)`. */
  answers?: true;
  /** Nobody writes this file by hand: a tool made it, or it's a copy of a library. */
  made?: true;
  /** The library by other people that this file is a copy of, as it calls itself: "Skeleton V2.0.4". */
  library?: string;
  /** Functions, classes and types in this file. Missing when we can't read them in this language yet. */
  symbols?: CodeSymbol[];
  /** True for a file we normally leave out, such as a PDF or a library in "vendor". It's here because a page links to it, and it's never opened. */
  unread?: true;
  /** Addresses in a page or stylesheet that should be a file in the repo, but there's no such file. */
  broken?: string[];
}

export interface Edge {
  from: string;
  /** A file path, or a folder path when kind is "folder" (Go, Java wildcards, C#). */
  to: string;
  kind: "file" | "folder";
  /** Why the road exists: code that uses other code (with or without an import), a link to a page, or media being shown. */
  type: "import" | "link" | "media";
  /** For a link: the file doesn't lead a visitor there, but asks the server for something, and this is the code that answers. */
  asks?: true;
  /** True when the road was found by searching text instead of by tree-sitter, so it may be wrong. */
  estimated: boolean;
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
    /** True for a link to a commit that isn't on a branch we know. GitHub also shows commits from copies of a repo this way. */
    unsure?: boolean;
    url?: string;
  };
  generatedAt: string;
  stats: {
    files: number;
    parsedFiles: number;
    estimatedFiles: number;
    /** Files that were only searched quickly, or not at all, because time ran out. Missing when there was enough. */
    hurried?: number;
    skippedFiles: number;
    edges: number;
    lines: number;
    languages: Record<string, number>;
    /** True when the repo was bigger than the limits and only part of it is mapped. */
    truncated: boolean;
    /** How many files that is. */
    notMapped?: number;
    /** Folders and files that the project keeps out of its downloads, so we never saw them. "*" when that's nearly everything. */
    keptOut?: string[];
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
