# Phase 1: Safety net

Branch `phase-1-safety-net`, made from `main` (4e4ecae) on 24 December 2026. Nothing is pushed or merged.

**Goal:** add a linter and a GitHub check that runs every test on every push, and remove the dead `min.js` and `map`
endings (#36), without changing what the app does.

## Findings covered

| # | Finding | Result | Commit |
|---|---|---|---|
| Q5 | No linter | ESLint 10 with `eslint-config-next` (its `core-web-vitals` and `typescript` settings) and `npm run lint`. The first run found 50 errors and 17 warnings. 6 are fixed without a change in behaviour and 1 is kept on purpose, with its reason; the other 60 are warnings, listed below. The README says which Node versions it needs | 8a1f093, a4f1387, 7350a3f |
| — | No automatic checks | `.github/workflows/ci.yml` runs `npm ci`, the type check, lint, tests, `selftest` and `build` on every push and pull request. Node 24, read-only access, no secrets | dc75ec3 |
| 36 | `min.js` and `map` in the list of binary endings can never match | Removed. Only the part after the last dot is looked up, so `min.js` never matched, and `.map` files are left out by an earlier rule. A test pins that minified files and source maps are still left out; another checks that every ending in the list can match, and failed first (`min.js has a dot`) | 93cc0e7, 0ae7869 |

### What ESLint found, and what was done

Fixed, with no change in behaviour (8a1f093):

- `useAsImport` in `lib/parser.ts` isn't a React hook, but its name made ESLint treat it as one. Now `treatUseAsImport`.
- Local variables called `module` in `lib/project.ts` and `lib/resolve.ts` are now `goModule` and `swiftModule`.
- `lib/city/framing.ts` returned a shot by leaving out one field with an unused variable. It now names the four
  fields it returns.
- `components/explorer.tsx`: two effects now list `setStop`. It changes only when `answer` does. The first effect
  already runs when `answer` changes, and the second runs on every render (`guide` is a new object each time), so
  neither runs at a different time.
Kept on purpose: the GitHub image preview in `components/place-panel.tsx` stays a plain `<img>`, with the reason next
to it. `next/image` would send every picture through the host's image service, which has a small free allowance.

Left as warnings, because changing them would change how the page behaves. Six of these rules come from the React
Compiler, which RepoPolis doesn't use. `eslint.config.mjs` makes them warnings instead of errors; every other rule of
Next.js's settings is unchanged.

| Rule | What it points at | Where (line) |
|---|---|---|
| `react-hooks/set-state-in-effect` (16) | State set straight away inside an effect, which costs one extra render | `components/code-viewer.tsx` 32; `components/diagram.tsx` 22; `components/explorer.tsx` 238, 246, 254, 273, 276, 504; `components/folder-page.tsx` 10; `components/place-panel.tsx` 134, 213, 266; `components/repo-page.tsx` 55, 80; `components/share.tsx` 16, 39 |
| `react-hooks/immutability` (15) | three.js objects and props changed in place, which the 3D scene does every frame on purpose | `components/city/camera.tsx` 82, 204; `components/city/scene.tsx` 130, 167, 168, 188, 190, 194, 207, 210, 227, 346, 351; `components/city/signs.tsx` 21, 55 |
| `react-hooks/exhaustive-deps` (13) | Effects and memos that leave out a value on purpose. Adding it would make them run at other times | `components/city/camera.tsx` 148, 210 (3 notes); `components/city/scene.tsx` 103, 104; `components/explorer.tsx` 125, 141, 243, 274; `components/legend.tsx` 33; `components/use-address.ts` 56, 65 |
| `react-hooks/refs` (12) | A ref read or written while drawing, mostly to keep the newest callback for listeners | `components/city/camera.tsx` 128; `components/city/scene.tsx` 102, 103, 150, 306; `components/diagram.tsx` 18; `components/explanation.tsx` 21; `components/explorer.tsx` 291 (4 notes); `components/use-address.ts` 38 |
| `react-hooks/preserve-manual-memoization` (2) | Memos the compiler couldn't keep | `components/explorer.tsx` 126, 128 |
| `react-hooks/use-memo` (1) | `useMemo(lazyScene, [attempt])` isn't an inline function | `components/explorer.tsx` 105 |
| `react-hooks/static-components` (1) | The 3D view is made as a new component after a failure, so it loads again | `components/explorer.tsx` 367 |

`components/legend.tsx` 33 is part of #22 (phase 4).

## Before and after

Node 24.15.0, npm 11.12.1, Windows 11.

| Check | Before (4e4ecae) | After |
|---|---|---|
| `npm ci` | 225 packages, 34 s | 527 packages, 31 s (clean clone) |
| `npm run typecheck` | passes | passes |
| `npm run lint` | none | 0 errors, 60 warnings, about 17 s |
| `npm test` | 123 of 123 | 125 of 125 |
| `npm run selftest` | passes: 25 files, 18 roads, 24 read with tree-sitter, 0 by regex | the same |
| `npm run build` | passes, 33 s | passes |
| `npm audit` | 0 known holes | 0 known holes |

Packages added for development only: `eslint` 10.17.0 and `eslint-config-next` 16.5.3, with their plugins. Two data
packages that `next` also uses moved up a patch, because the new plugins need it: `caniuse-lite` 1.0.30001834 to
1.0.30001835 and `baseline-browser-mapping` 2.11.44 to 2.11.46. Nothing else changed.

ESLint 10 is the supported version; 9 is past its support window. Three plugins inside `eslint-config-next`
(`eslint-plugin-react`, `eslint-plugin-jsx-a11y`, `eslint-plugin-import`) don't list ESLint 10 yet, so `npm ci` prints
three "overriding peer dependency" warnings. It still installs, and every rule ran. Next.js's own documentation says
its config supports ESLint 10.

The GitHub workflow was rehearsed on this computer: a clean clone of the branch with Linux line endings, `CI=true`,
and the same six steps in order. All six passed: `npm ci` 31 s (with the three warnings), type check 6 s, lint 11 s,
tests 125 of 125 in 5 s, `selftest` 1 s, build 19 s.

**Speed tests.** Five tests fail when code takes longer than 100 to 300 ms; on a quiet machine it takes 3 to 42 ms.
The first two test runs of the baseline, straight after a fresh install with a game running, failed two of them
(389 ms against 300, 159 ms against 150). Every run after that passed. GitHub's shared machines can be slower than
this laptop, so these may fail there now and then.

**One run that stopped early.** Once, right after the #36 change, `npm test` counted 112 tests with 1 failure instead
of 125: most likely one test file stopped part way. Its output wasn't kept. It didn't happen again in 6 more full
runs, 15 runs of the 14-test server file, or any run after that, so the cause is unknown.

## Second review

A fresh reader went through the whole diff. It found no bugs and confirmed that no change alters what the app does:
every rename is complete, both effects run on the same renders as before, and `framing.ts` returns the same fields.
It also rehearsed `npm ci` against the lockfile and checked the type check without the files only a local build makes.

| Point | What was done |
|---|---|
| ESLint 10 needs Node 20.19 or 22.13, but the README said 20.16 was enough | README corrected, 7350a3f |
| The second #36 test checked the list, not the rule that uses it | It now checks that every ending is really left out, 0ae7869. Emptying the rule's list on purpose makes it fail |
| The speed tests could fail on GitHub's slower machines | Question 2 below |
| Warnings never fail lint, so new ones can slip in | Part of question 1 below |
| A pull request from a branch of this repo runs the workflow twice (once for the push, once for the request), and a newer push stops an older run | Left as it is: the brief asks for every push and every pull request, and the newest commit always gets a full run |
| Two data packages used by `next` moved up a patch | Said so above |

## Checked in the browser

This phase should change nothing a visitor sees, so this was a short check of the places the edits touch, on a
production build of the branch (`npm run build`, then `npm start`) in Chrome, without an AI key.

| Flow | Result |
|---|---|
| Start page, then the sindresorhus/ky example | the city opens, map key and first-tour button shown |
| First tour: start it, go to stop 2, press Escape | the tour ends and the answer stays open, as before |
| A new question while that answer is open | the new answer opens at its start, with no tour running |
| Open `media/logo.png` from search | the panel shows the picture from GitHub (the plain `<img>` kept in 8a1f093) |

No errors in the console.

## Not verified

- **The workflow on GitHub.** Nothing is pushed, so it has never run there. The rehearsal above ran on Windows, not
  on GitHub's Ubuntu machines, so a file name that differs only in capitals would not have shown up.
- **GitHub's speed.** Whether the five speed tests pass reliably on GitHub's shared machines.

## Questions for me

1. **React Compiler rules.** 46 of the 60 warnings come from rules for the React Compiler. Making them pass means
   reworking how the 3D scene, the explorer and the panels keep state, with browser checks afterwards. Do that in a
   later phase and make them errors again, or leave them as warnings? Until then, lint could also be told to fail
   when there are more than today's 60 warnings (`eslint --max-warnings 60`), so no new ones slip in.
2. **Speed tests on GitHub.** If they turn out to fail now and then on GitHub's machines: run the test files one at
   a time there (`--test-concurrency=1`, slower but quieter), raise their limits, or keep them as they are and
   repeat a failed run?

## Next phase

Phase 2, the server: first your answers to Q3 (AI answers per visitor) and Q6 (a cap on maps waiting to be made).
