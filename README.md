# RepoAtlas

Explore any codebase as a 3D city. This is **phase 1 (weeks 1–3)**: turning a GitHub repo, or any code folder on your computer, into the map data the city will be built from.

- **Buildings** are files. Height = lines of code.
- **Districts** are folders near the top of the repo. Big ones are split into their subfolders automatically.
- **Roads** are imports: which file uses which.

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run selftest        # maps a small sample repo in 9 languages and checks every road
npm test                # unit tests
npm run dev             # open http://localhost:3000, then paste a GitHub link or pick a folder
```

From the terminal:

```bash
npm run analyze -- https://github.com/sindresorhus/ky
npm run analyze -- pallets/flask
npm run analyze -- --dir ../any-folder-on-your-computer
```

Each run saves `maps/<owner>-<repo>.json`.

**Optional:** downloads work without a GitHub token. If GitHub ever starts limiting them, copy `.env.example` to `.env.local` and add a `GITHUB_TOKEN`.

**Your own folders stay on your computer.** The page reads a picked folder in your browser and never uploads it.

## How it works

| File | Job |
|---|---|
| `lib/github.ts` | Downloads the whole repo as one `.tar.gz` (one request, not one per file) |
| `lib/tar.ts` | Unpacks it in memory, with no extra packages |
| `lib/files.ts` | Leaves out `node_modules`, builds, lockfiles, images and other binaries |
| `lib/languages.ts` | Works out each file's language, plus the tree-sitter queries and regex fallbacks for imports |
| `lib/parser.ts` | Reads imports with tree-sitter. Where tree-sitter can't, it uses regex and marks the file `"parsedBy": "regex"` (estimated) |
| `lib/parser-node.ts`, `lib/parser-browser.ts` | Tell the parser where tree-sitter's files are: on disk, or by URL |
| `lib/folder.ts`, `lib/folder-worker.ts` | Read a picked folder and map it in a background thread in the browser |
| `lib/resolve.ts` | Turns `"../utils"` or `app.models` into a real file in the repo, or an outside package name |
| `lib/analyze.ts` | Builds the final map: files, districts, roads, stats |
| `app/api/analyze/route.ts` | `POST /api/analyze` with `{ "url": "…" }` returns the map |
| `app/page.tsx`, `app/results.tsx` | The page: a GitHub link or folder in, a 2D skyline preview of every district out |
| `scripts/copy-wasm.ts` | Copies tree-sitter's files into `public/` for the browser. Runs by itself before `dev` and `build` |

Tree-sitter is set up for JavaScript, TypeScript, Python, Go, Java, Rust, Ruby, C, C++ and C#; if a grammar fails to load, that language falls back to regex. Kotlin, PHP, Swift, Dart, Vue, Svelte, CSS and HTML use regex for now, so their roads are marked estimated.

## The map data

`lib/types.ts` defines the format. The 3D city (weeks 4–7) and the AI layer (weeks 8–10) both read it:

```jsonc
// example values
{
  "repo": { "owner": "sindresorhus", "name": "ky", "commit": "…" },
  "stats": { "files": 42, "edges": 97, "estimatedFiles": 0 },
  "districts": [{ "path": "source", "label": "", "files": 18, "lines": 2400 }],
  "files": [{ "path": "source/core/Ky.ts", "lines": 380, "importedBy": 6, "parsedBy": "tree-sitter" }],
  "edges": [{ "from": "source/index.ts", "to": "source/core/Ky.ts", "kind": "file" }]
}
```

`label` stays empty until the AI layer writes plain-English district names. Use `commit` as the cache key: the same commit always gives the same map.

## What's left for weeks 2–3

- [x] Make tree-sitter do the reading
- [x] Map any folder from the page
- [ ] Add roads for links between web pages, and buildings for images and media
- [ ] Run it on 10 real repos in different languages and fix whatever roads go missing
- [ ] Read `tsconfig.json` `paths` so custom aliases like `~/lib` resolve (only `@/` and `~/` are guessed today)
- [ ] Monorepos: link `import "@myorg/ui"` to the repo's own `packages/ui`
- [ ] Save maps in Supabase by commit, so a repo is only analyzed once
- [ ] Add tree-sitter queries for Kotlin, PHP and Swift
- [ ] List the functions inside each file
