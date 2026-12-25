# Phase 3: Map accuracy and speed

Branch `phase-3-map`, made from `main` (865e8eb) on 25 December 2026. Nothing is pushed or merged.

**Goal:** turn imports into the right roads in five more cases, connect big Go projects about seven times faster, and
make a big picked folder keep the files that say the most, as a GitHub repo already does.

## Findings covered

All six were still open in `AUDIT.md`. Each fix, and each fix from the second review, has a test that failed first.

| # | Finding | Result | Commit |
|---|---|---|---|
| 10 | Go and Java folder imports checked every name in the folder | A file that imports a whole folder now looks up the names it uses, or the folder's names when those are fewer. The roads come out the same, in the same order. Connecting a made-up Go project of 5,000 files: 7.3 s before, 1.0 s after (see below) | 8b12fad |
| 27 | A `baseUrl` folder with the same name as an npm package hid the package | With `baseUrl: "src"` and a folder `src/react/` that has no index file, `import React from "react"` is the outside package again when a `package.json` in the repo depends on `react`. The same goes for Node's own modules, like `util` and `events`, which no `package.json` lists. A folder with no package of that name (`src/widgets/Card/`) still gets its road, a file found through `baseUrl` still comes first, as in TypeScript, and a shortcut written out in `paths` (`"shared/*"`) keeps its folder. `"*"` in `paths` works like `baseUrl` | a833cbf, 60e513a, 6f9d351 |
| 29 | Sass `index.scss` and `.sass` partials weren't found | `@use "theme"` also finds `theme.sass`, `_theme.sass`, `theme/index.scss`, `theme/_index.sass` and `theme/index.sass`, in Sass's own order: a plain `.css` or `.less` file with the same name only when there's no Sass file or partial. A Less file still looks for `.less` first, and a plain `.css` file for `.css` | e9fd5d9, f3ff222, bc414d0 |
| 30 | A road narrowed to one file by a name was never marked as an estimate | `import com.shop.pay.Card` with no `Card.kt` leads to the one file in that folder that declares `Card`. That road is now drawn as an estimate, like the other roads found by matching names. If another import names that file exactly, the road is exact, whatever order the imports come in | 2858224, 8ed4cbb |
| 33 | C and C++ includes written with backslashes weren't followed | `#include "sub\util.h"` and `"..\include\api.h"` are read as forward slashes, the way compilers on Windows read them | 8c8309c |
| 28 | A picked folder over the file limit kept the files that came first in the listing | A picked folder opens at most 20,000 files. Now every file is listed first, and the openings are shared out the way a repo's map is. Files a page may link to keep their names as before (up to 10,000). Pictures get up to 2,000 openings. Code gets the rest, best first: the project's own files, then tests and documents, then sample files, a few from every folder at a time. A file that can't be opened gives its place to the next one. Lockfiles and other files that are never read or linked aren't opened. At most 40,000 files of each kind wait in memory. The terminal version (`npm run analyze -- --dir`) uses the same code | 13d5371, 6da7ea8 |

`docs/accuracy.md` and `AUDIT.md` are updated in 1e762ba, and again with this report for the last two fixes.

## Second review

A fresh reader went through the whole diff and ran scripts of its own. It ran the old and new #10 code side by side
on 80,000 random inputs: Go, Java, Kotlin, Scala and PHP, names declared by several files, Go's `_` and `.` imports,
and copies of a folder for other platforms. It found no difference in the roads or their order. It also compared the
#28 choice with a full sort on 3,000 random folders, and checked the counts at exactly 20,000 and 40,000 files.

It found five real problems, all fixed with a test that failed first:

| Problem | Fix |
|---|---|
| #30: the road was an estimate or exact depending on which import came first, when one import named the class and another the file | 8ed4cbb. Roads found by a name are added after the exact ones |
| #28: pictures and files kept only by name ranked level with code. 25,000 pictures in many folders left 2,600 code files on the map, not 5,000 | 6da7ea8. Each kind gets its share, as on a repo's map |
| #28: a file that couldn't be opened used up its place, so 19,999 were opened instead of 20,000 | 6da7ea8. The next file takes its place |
| #27: the first fix took every folder found through `baseUrl` for an outside package, so `import "widgets/Card"` became a made-up package called `widgets` | 60e513a. A folder gives way only to a package the project depends on |
| #29: `theme.css` next to `_theme.sass` led to `theme.css`. Sass takes the partial | f3ff222. Sass files and partials first, `.css` after them |

A second fresh reader then checked those five fixes alone, comparing the same projects on this branch, on the commit
before the fixes and on `main`. It ran 400 random folders through the new `walk()`, with failing files and every
kind of folder and file: what reaches the map was the same as before the fix, the counts always added up, and no
file was opened twice. It found two real problems and one smaller one, all in the new #27 and #29 code, all fixed
with a test that failed first:

| Problem | Fix |
|---|---|
| #27: Node's own modules are never listed in a `package.json`, so a `baseUrl` folder called `util` or `events` hid them again | 6f9d351. They count as known packages. The list matches Node 24's own list |
| #27: a shortcut written out in `paths` (`"shared/*"`) lost its folder when a `package.json` also listed that name, as a monorepo's workspace packages do | 6f9d351. Only `baseUrl` and `"*"`, which every name falls into, give way to a known package |
| #29: a plain `.css` file's `@import "theme"` took `_theme.scss` over `theme.css`. Plain CSS can't load Sass | bc414d0. A `.css` file looks for `.css` first |

These last three fixes are small and covered by tests, but no fresh reader went over them again.

## Before and after

Node 24.15.0, npm 11.12.1, Windows 11.

| Check | Before (865e8eb) | After |
|---|---|---|
| `npm ci` | 527 packages, 33 s, 0 known holes, the same 3 "overriding peer dependency" warnings as phase 1 | no package changed |
| `npm run typecheck` | passes, 10 s | passes |
| `npm run lint` | 0 errors, 60 warnings | 0 errors, 60 warnings (the same ones, all in `components/`) |
| `npm test` | 136 of 136, 7.1 s | 144 of 144 (8 new tests) |
| `npm run selftest` | passes: 25 files, 18 roads, 24 read with tree-sitter, 0 by regex | passes, the same counts |
| `npm run build` | passes, 24 s | passes |

**Connecting a big Go or Java project (#10).** Two made-up projects as big as a map gets, 5,000 files each. Go: 250
folders of 20 files, each file declaring 40 types, importing 15 other folders and using 3 names from each. Java: 25
packages of 200 classes, each importing 10 packages with `.*`. The files were read once; the timed part is
connecting them (`buildRepoMap` with the reading results kept), 5 runs each, on this laptop with nothing else running.

| | Before: median (fastest to slowest) | After | Roads |
|---|---|---|---|
| Go | 7,259 ms (7,100 to 7,499) | 1,028 ms (984 to 1,205) | 225,000, the same list before and after |
| Java | 843 ms (774 to 968) | 660 ms (646 to 725) | 145,000, the same list before and after |

"The same list" was checked with a fingerprint of the whole list of roads, in order. The second reviewer's 80,000
random comparisons say the same.

**Accuracy (`npm run accuracy`).** Run before any change and again on the last commit, on the same commit of each
repo (each repo's newest commit on 25 December 2026, pinned, so both runs read the same code):

| Repo | Roads before | Roads after | Imports found | Missed |
|---|---|---|---|---|
| square/okio | 1473 (1080 est.) | 1473 (1120 est.) | 876 (100%) | 0 |
| the other 14 | the same | the same | the same | the same |

The 40 okio roads are imports of a class kept in a file with another name (#30). None of the 15 repos has `.sass`
partials, a `baseUrl` folder named like a package, or includes with backslashes, so #27, #29 and #33 don't change the
table. The full table is in `docs/accuracy.md`. The pinned commits: ky 1feef4d, taxonomy 298a885, starlight 4958a7d,
flask 49943b5, gin 78e2377, gson e44a74a, okio 0ad572b, fd d5e5384, sinatra 2e3f791, cJSON 6d9f244, fmt ec3aa08,
Slim ac00f5b, Dapper 03e41f4, Kingfisher 27b6d12, bloc 57a0226.

**A big folder on disk (#28).** A folder of 20,500 sample files in `__fixtures__/`, 3,000 pictures in `assets/`, and
3 real code files in `src/` and `zoo/`, mapped with `npm run analyze -- --dir`. The map has 5,000 code files, the 3
real ones among them with both their roads, and 2,000 pictures; 16,503 files are counted as not fitting. Before, only
the first 20,000 files listed were opened, and `__fixtures__` comes first, so the real code wasn't on the map.

## Checked in the browser

Nothing new to see in the page: this phase changes how a map is built. The one part that runs in the browser is
reading a picked folder (#28), and the browser's folder window can't be driven by a script. It is covered by tests
with pretend folders, and by the terminal version on a real folder (above), which runs the same code.

## Not verified

- **The real folder window** in Chrome, Edge and Firefox. Firefox and Safari use a different way in that already got
  every file with its size, so #28 doesn't change them.
- **#27, #29 and #33 on real public projects.** None of the 15 standard repos has these cases, so they're covered by
  tests only.
- **The times in the accuracy table** are from one laptop and move by 10 to 30% between runs.

## Left as it is

- In an old-style `.sass` file, `@use "theme"` with quotes is followed, but `@import vars` without quotes, which that
  style allows, isn't. This is how `.sass` files were read before this phase too. Added to the known gaps in
  `docs/accuracy.md`.
- A picked folder decides which folders are only kept by name (`dist` next to a `package.json`) from the files it
  opened. If a big folder's `package.json` is one of the files left out, its `dist` folder is read instead. This was
  already so before this phase.

## Questions for me

None new from this phase. Phase 1's two questions are still open: the React Compiler warnings, and what to do if the
speed tests fail now and then on GitHub's machines.

## Next phase

Phase 4, the page and the 3D city: first your answers to questions 7 (a file in a link that isn't on the map) and 8
(old Safari).
