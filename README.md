# RepoAtlas

Explore any codebase as a 3D city. Paste a GitHub link, or pick any code folder on your computer, and walk through it.

- **Buildings** are files. Taller means more lines, wider means more files use it, and each row of windows is a function.
- **Districts** are folders near the top of the repo. Big ones are split into their subfolders automatically.
- **Roads** show which file uses which: imports, links between web pages, and pages showing images. Roads found by searching text instead of reading the code properly are marked as estimates.
- **Images, fonts, video and audio** are small buildings. They're never opened, only listed.

## Run it

You need Node.js 20 or newer.

```bash
npm install
npm run selftest        # maps a small sample repo in 9 languages and checks every road
npm test                # unit tests
npm run dev             # open http://localhost:3000, then paste a GitHub link or pick a folder
```

Every repo has an address like GitHub's: `http://localhost:3000/pallets/flask`.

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
| `lib/files.ts` | Leaves out `node_modules`, builds, lockfiles and binaries, and recognizes images and other media |
| `lib/urls.ts` | Finds the pages, styles and media that HTML, CSS and other code point to |
| `lib/languages.ts` | Works out each file's language, plus the tree-sitter queries and regex fallbacks for imports |
| `lib/parser.ts` | Reads imports with tree-sitter. Where tree-sitter can't, it uses regex and marks the file `"parsedBy": "regex"` (estimated) |
| `lib/parser-node.ts`, `lib/parser-browser.ts` | Tell the parser where tree-sitter's files are: on disk, or by URL |
| `lib/folder.ts`, `lib/folder-worker.ts` | Read a picked folder and map it in a background thread in the browser |
| `lib/resolve.ts` | Turns `"../utils"` or `app.models` into a real file in the repo, or an outside package name |
| `lib/analyze.ts` | Builds the final map: files, districts, roads, stats |
| `lib/symbols.ts`, `lib/names.ts` | List the functions inside each file, and connect files that use each other without an import |
| `app/api/analyze/route.ts` | `POST /api/analyze` with `{ "url": "…" }` returns the map |
| `scripts/copy-wasm.ts`, `scripts/make-demo.ts` | Prepare tree-sitter's files and the start page's city. Run by themselves before `dev` and `build` |

The 3D city is split in two. The maths knows nothing about 3D libraries, so it can be tested without a browser:

| File | Job |
|---|---|
| `lib/city/treemap.ts`, `lib/city/layout.ts` | Divide the ground into districts and plots (a squarified treemap) and size the buildings |
| `lib/city/roads.ts` | Choose which roads to draw, and bend each one over the rooftops |
| `lib/city/framing.ts`, `lib/city/picking.ts` | Work out where the camera should stand, and which building is under the mouse |
| `components/city/geometry.ts`, `buildings.ts`, `ground.ts`, `road-mesh.ts`, `traffic.ts` | Draw it. All buildings of one shape are a single draw call, and their windows are painted by the graphics card |
| `components/city/scene.tsx`, `camera.tsx`, `signs.tsx` | Put it together: light, time of day, camera and the signs above the districts |
| `components/explorer.tsx` | The page around the city: search, panels, map key and list view |

Tree-sitter reads JavaScript, TypeScript, Python, Go, Java, Kotlin, Scala, Rust, Ruby, PHP, C, C++, C#, HTML, CSS, Vue and Svelte. Swift, Dart, Astro, SCSS and Less use text search for now, so their roads are marked as estimates. If a grammar fails to load, that language falls back to text search too.

## The map data

`lib/types.ts` defines the format. The 3D city and the AI layer both read it:

```jsonc
// example values
{
  "repo": { "owner": "sindresorhus", "name": "ky", "commit": "…" },
  "stats": { "files": 42, "edges": 97, "estimatedFiles": 0 },
  "districts": [{ "path": "source", "label": "", "files": 18, "lines": 2400 }],
  "files": [{ "path": "source/core/Ky.ts", "lines": 380, "importedBy": 6, "parsedBy": "tree-sitter" }],
  "edges": [{ "from": "source/index.ts", "to": "source/core/Ky.ts", "kind": "file", "type": "import", "estimated": false }]
}
```

`label` stays empty until the AI layer writes plain-English district names. Use `commit` as the cache key: the same commit always gives the same map.

## Progress

See [PROGRESS.md](PROGRESS.md) for what's finished, what's next and what to improve.
