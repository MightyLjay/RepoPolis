# Audit, 22 and 23 December 2026

Made on the branch `audit`, from `demo-ready` (dbaa36b). It has been in `main`, and online, since the site's first
deploy.

## Status on 28 December 2026

- **Findings:** all 37 are fixed, in `main` and on the live site, https://repopolis-zeta.vercel.app. Each fix's commit
  is in the tables below. One part of finding 11 works on an ordinary server, but not on Vercel: see its row.
- **Tests:** 33 of the 37 have a test that runs on every push. The other four are 7, 14 and 15, which were tried again
  in Chrome on 28 December, and 18, which only removed code that did nothing.
- **Questions:** all nine are answered.
- **Not checked yet:** Firefox, Safari, a real phone and the browser's own folder window. See "Not verified" at the end.

The rest of this file is the audit as it was made, with each finding's status kept up to date. The seven phases that
followed each have a report in [docs/reports](docs/reports), and the
[last one](docs/reports/phase-7-wrap-up.md) sums them all up.

## Plan

1. **Baseline.** Clean install from the lockfile, type check, unit tests, `selftest`, production build. There is no
   linter in this project, so a one-off strict type check (unused code) stands in for it. `npm audit` for known
   holes in packages.
2. **Flows, in a real browser** against a local production build:
   - start page: paste a link, the example links, a bad link, a link to a repo that does not exist, a private repo
   - a city: search, open a folder, open a file, show code, explain a file, the list view, Back and reload
   - ask a question with the AI, without the AI (no key), and with the AI failing
   - tour, tour link, a broken tour link
   - picked folder (permission before anything goes to the AI)
   - badge and picture routes, the 404 and error pages
3. **Read the code** in separate areas at the same time:
   - the server: API routes, input checks, rate limits, cache, secrets
   - reading code: download, unpacking, parser, resolver, picked folders
   - the page and the 3D city: state, address, slow spots, accessibility
   - docs and dead code
4. **Fix** clear bugs one at a time: a failing test first, then the fix, then the whole suite. One commit each.
5. **Tests** for important flows that have none.
6. **Second review** of the whole diff by a fresh reader, and fix what is real.

Out of bounds: pushing, merging, deploying, the real database, changing keys, spending money. The AI key is on the
free plan, so the flow checks use a handful of requests and no more. Bigger redesigns and product choices go to
"Questions" at the end.

## Baseline (before any change)

Node 24.15.0, npm 11.12.1, Windows 11.

| Check | Result |
|---|---|
| `npm ci` | 225 packages in 74 s |
| `npm run typecheck` | passes |
| `npm test` | 106 of 106 pass, 8.3 s |
| `npm run selftest` | passes: 25 files, 18 roads, 24 read with tree-sitter, 0 by regex |
| `npm run build` | passes |
| lint | none set up. A strict type check for unused code found 1: `SharedUniforms` in `components/city/scene.tsx:12` |
| `npm audit --omit=dev` | 0 known holes |

## Flows checked in Chrome

Three local servers from the same build: the real AI key (port 3000), no key (3001), and a made-up key (3003),
so the AI's failure paths are real. No database, so nothing outside this computer was written.

| Flow | Result |
|---|---|
| Start page, empty link, text that isn't a link, a GitLab link | clear message each time, no request sent |
| A repo that doesn't exist, by link and by address | "Couldn't find …, check that the repo is public", with Try again (0.4 s) |
| Build sindresorhus/ky | 116 buildings in 6 districts, 3.9 s the first time |
| Search, open a file, show code, close with Escape | works; focus goes back to Show code |
| Explain a file (AI) | 5.7 s |
| Reload with a file open; Back | reload reopens it; Back closes it and stays on the city |
| Address naming a file that isn't on the map, or `<script>` | the city opens with nothing selected, no error, nothing runs |
| List view | works; files sit under "Open a file" per district |
| Keyboard only: type, arrow down, Enter | opens the file |
| Ask a question, tour to the end, copy the tour link, open it in a new tab | works, 4.7 s, 3 stops; without the database the link carries the tour (`#tour=`) |
| Three broken tour links | "The tour in this link couldn't be opened …", city still usable |
| Badge, picture, 404 page, bad requests to every API route | 200 svg, 200 png, 404 page, 400 with a plain message |
| Picked folder: keep it on my computer | answer from the map, 0 AI requests |
| Picked folder: send and use AI | `.env` never sent; `const API_KEY = "sk-…"` arrived as `"[hidden]"` |
| Picked folder of one binary; of only images | "There's nothing to map in that folder"; a 2-building city |
| `/folder` with nothing picked | "No folder open" |
| No AI key | answer and tour from the map; no Explain button |
| Made-up AI key | "The AI didn't answer", then the map's answer; server log says "The AI answered 400" |
| Share dialog, Escape, Night and Day, a folder in the address, first tour | all work |
| Phone size (390 × 760) with a file open | fits, no sideways scrolling |

No page errors in the console in any flow. The only console lines are the browser's own notes about the 4xx/5xx
responses the flows asked for.

## After the fixes

The same checks on the final build of `audit`, with the same three servers.

| Check | Before | After |
|---|---|---|
| `npm run typecheck` | passes | passes |
| Strict check for unused code | 1 | 0 |
| `npm test` | 106 of 106 | 123 of 123, 3.3 s |
| `npm run selftest` | passes | passes, same counts |
| `npm run build` | passes | passes |
| `npm audit --omit=dev` | 0 known holes | no package changed |
| Every flow above, with the real AI | all work | all work; the folder check again sent no `.env` and hid the key |
| No AI key; made-up AI key | all work | all work |
| A new question mid-tour; Back, a new question, Forward | page crashed | the new answer shows |
| Quick click on a building | 1 of 4 | 4 of 4 |
| Right key on a district's bars during a tour | moved the tour | stays at the stop |

## Findings

Line numbers of findings fixed in the audit are from `demo-ready`, those of findings fixed in a phase from `audit`.
"Fixed" means a test that failed first and passes now, unless it says the check was done in the browser.

### High

| # | Finding | Where | Status |
|---|---|---|---|
| 1 | Asking a new question during a tour, or Back, a new question, then Forward, crashed the page to "Road closed". The stop number outlived its answer. Seen in Chrome both ways. | `components/explorer.tsx` (stop state) | Fixed, ac015ad. Checked again in Chrome |
| 2 | One crafted file held up the server for every visitor while its city was made: a pattern read ahead again from every possible start. On a quiet machine, with the inputs the tests use: 1 MB of PHP `use x` lines 1.1 s, a Package.swift of open `.target(` 0.6 s, HTML of tag starts 2.1 s, CSS `url(` 1.7 s, JS `import` 1.1 s, C# with 5,000 usings against 20,000 namespaces 1.5 s. A bigger file takes longer, and a repo can hold many. (The commit messages give 6 to 23 s: those were measured while Chrome and three servers were running.) | `lib/symbols.ts:208`, `lib/project.ts:135`, `lib/urls.ts:42,48`, `lib/languages.ts:71`, `lib/resolve.ts:350` | Fixed, now 3 to 42 ms: d42a3c2, c7511dd and a47b3cf, 844c826, cc7ce03. Tests made strict in 5245157 |

### Medium

| # | Finding | Where | Status |
|---|---|---|---|
| 3 | A short commit number followed by a folder (`abc1234/src`, `abc1234/docs`) downloaded the whole repo again for every folder | `lib/server/maps.ts:39-43` | Fixed, 578369e |
| 4 | 300 made-up short commit numbers a minute from one visitor pushed every map and answer out of the server's memory. Files read for the AI could do the same | `lib/server/cache.ts` (`remember`) | Fixed, 4edb452 and 69de694 |
| 5 | The AI routes said "The AI's answer couldn't be used" for problems that had nothing to do with the AI (a file with no code, GitHub not sending a file) and still used up one of the visitor's 15 AI answers a minute. Maps made for an AI answer or a shared link's picture didn't count toward the map limit. | `lib/server/ai-route.ts:77-102`, `app/picture/[owner]/[repo]/route.tsx:22` | Fixed, 2709057, 69de694, d571f06 |
| 6 | A short tour link opened with a visitor's own question as its heading and no note, while the code said a saved tour is always ours | `lib/share.ts:39`, `app/api/tour/route.ts:2` | Fixed, 3935947 (only matters once the database is on) |
| 7 | A quick click on a building was often ignored: a hover that arrived between press and release redrew the city and the press was forgotten | `components/city/scene.tsx:318-341` | Fixed, cd33b49. In Chrome: 1 of 4 clicks worked before, 4 of 4 after |
| 8 | Opening a big project's city held the page while the search box tried 11 example questions, each gathering every word again. Signal-iOS: 1.2 s | `lib/local-answer.ts:106`, `lib/relevant.ts:80-90` | Fixed, dd04194 (0.3 s) |
| 9 | Go modules ending in `/v4` (Echo, Fiber, chi) were called "v4", so their files lost their roads | `lib/analyze.ts:150` | Fixed, 24d14c4 and 7c820de (a folder really called `v1` keeps that name) |
| 10 | Go and Java folder imports check every name in the folder. About 5 s on a made-up project the size of Kubernetes | `lib/names.ts:94-101` | Fixed, 8b12fad (phase 3). A folder import looks up the names the file uses, or the folder's names when those are fewer, with the same roads in the same order. A made-up Go project of 5,000 files: 7.3 s before, 1.0 s after |
| 11 | Maps wait in one line, three at a time, with no limit on how many wait and no way to drop one whose visitor gave up | `lib/server/maps.ts:63` | Fixed, 249b308, 249a17c and 46ac92e (phase 2). At most 10 wait; the next visitor gets 503, "busy, try again in a minute", and isn't charged a map. A map leaves the line once everyone waiting for it has left; until then it keeps its place. A production build showed the request's signal ends about 1 s after the visitor leaves. On Vercel it doesn't: that has to be switched on in a `vercel.json`, says its documentation. So on the live site a map is still made after its visitor left, and saved for the next one. The limit of 10 works there |

### Low

| # | Finding | Where | Status |
|---|---|---|---|
| 12 | A tour packed into a link could carry the number of another saved answer, so "Copy tour link" would lead somewhere else | `lib/share.ts` (`openSharedTour`) | Fixed, ed26388 |
| 13 | Two districts could get the same name ("Town hall" and "Town Hall" on sindresorhus/ky) | `lib/ai/tasks.ts:52-61` | Fixed, 867c26a and 6b77cd6. Districts past the first 80, which the AI never sees, aren't checked |
| 14 | During a tour, pressing right on a district's bars also moved the tour on | `components/tour-bar.tsx:28` | Fixed, 9e4090a. Checked in Chrome: stop 2 before, stays at stop 1 after |
| 15 | The roads stayed at the old height when an open building changed height | `components/explorer.tsx:373` | Fixed, cf9fe71. Height change checked by script then. Seen in Chrome in phase 7: after switching to a phone's size, the roads start at the roof of the lower building |
| 16 | An import that climbs out of the repo (`../../outside.js`) drew a road to the top folder's index | `lib/resolve.ts:119` | Fixed, 11bb775 |
| 17 | Deno imports showed up as a package called "https:", and `npm:`/`jsr:` kept their prefix | `lib/resolve.ts:132` | Fixed, 71e308b. A web address is now named by its site (`deno.land`, `esm.sh`), so all packages from one site count as one |
| 18 | Dead code: a sign check against a value that never changed, an unused import | `components/city/scene.tsx:12,60`, `components/city/signs.tsx:51,63` | Fixed, 9d4288a |
| 19 | The share picture had no test | `app/picture/[owner]/[repo]/route.tsx` | Test added, 2638e5b |
| 20 | `/api/analyze` answers 422 for every failure and passes the error's own text to the visitor | `app/api/analyze/route.ts:34` | Fixed, 9a58914 (phase 2). 400 bad link, 404 not found, 422 empty or too big, 429 too many, 502 GitHub failed, 503 GitHub limiting, 504 too slow; anything else 500 with a general message, details in the server's log. The AI routes use the same check |
| 21 | `/api/analyze` zips the whole map again for every visit, also when it was in memory | `app/api/analyze/route.ts:32` | Fixed, 7a40303 and d3e7cc1 (phase 2). The zip is kept with the map in memory, for at most 4 names per map. A repeat visit to a made-up 3.4 MB map: 34 ms before, 0.3 ms after |
| 22 | Moving the mouse over the city redraws the legend's road counts on every hover | `components/legend.tsx:34-36`, `components/explorer.tsx:221` | Fixed, 7223bb2 (phase 4). The counts are kept per map, and the key doesn't draw again when only the mouse moved. A made-up map of 100,000 roads: about 5 ms on every mouse move before, 0.001 ms after |
| 23 | The first tour of a project with no code (only images) says "0 stops that tell you the most" | `lib/local-answer.ts:93` | Fixed, ba27348 and 8bcea2a (phase 4). No first tour is offered, by button or in the search box, when a project has no readme, code or tests (with AI on: no file the AI may read). A tour with no stops says so instead of "0 stops". Checked in Chromium with a folder of pictures |
| 24 | A file in the address that isn't on the map is dropped without a word | `components/explorer.tsx:86` | Fixed, f1e9476 and d379b61 (phase 4, question 7). The city opens with "That file isn't in this city: …", and a folder gets the same kind of note. A pasted GitHub link to a missing file is called a file. Checked in Chromium |
| 25 | The test canvas used to check for 3D support is never let go | `components/explorer.tsx:504`, `app/page.tsx:168` | Fixed, 620c4dc (phase 4). Its context is given back at once, and the check is made once per visit. In Chromium, moving between pages made no more checks |
| 26 | Safari before 16.4 has no `DecompressionStream`, so it can't open a city | `components/repo-page.tsx:20` | Fixed, 7563d7c and f78c820 (phase 4, question 8). "Your browser is too old to open this city. Please update it: …", before anything is downloaded and without Try again. Checked in Chromium with `DecompressionStream` taken away, not on a real old Safari |
| 27 | A `baseUrl` folder with the same name as an npm package hides the package | `lib/resolve.ts:162` | Fixed, a833cbf, 60e513a and 6f9d351 (phase 3). A folder found through baseUrl (or `"*"` in paths) gives way to a package that a package.json in the repo depends on, or to one of Node's own modules. Files found there still come first, as in TypeScript, and a shortcut written out in paths keeps its folder |
| 28 | A picked folder over the file limit keeps the files that come first in the listing, not the most useful ones | `lib/folders.ts:166` | Fixed, 13d5371 and 6da7ea8 (phase 3). Every file is listed first; names for links keep up to 10,000 openings, pictures up to 2,000, code the rest, the most telling first. A file that can't be opened gives its place to the next |
| 29 | Sass `index.scss` and `.sass` partials aren't found | `lib/resolve.ts:413` | Fixed, e9fd5d9, f3ff222 and bc414d0 (phase 3). Also `.sass` files and partials and a folder's index file, in Sass's own order: a plain `.css` only when there's no Sass file with that name. A plain `.css` file takes the `.css` file |
| 30 | A road narrowed to one file by a name is never marked as an estimate | `lib/analyze.ts:148` | Fixed, 2858224 and 8ed4cbb (phase 3). Drawn as an estimate, unless another import names that file exactly. Okio has 40 more estimated roads |
| 31 | The folder reader in the page shows a general message instead of the real reason | `lib/folder-worker.ts:32` | Fixed, 4b01fc1 and 7800676 (phase 4). A reason it can explain reaches the page ("None of the files in that folder could be read …"); a surprise still gets the general message, details in the console. A map too big to hand over to the page says so |
| 32 | The command line version stops at the first file it can't read | `lib/local.ts:25` | Fixed, 7ebef62 (phase 4). It skips the file and names it at the end. On Windows, with a file held open by another program: `EBUSY` and no map before, a map and "couldn't read 1 file" after |
| 33 | C and C++ includes written with backslashes aren't followed | `lib/resolve.ts:83` | Fixed, 8c8309c (phase 3) |
| 34 | A GitHub repo with nothing readable gives an empty city with no message | `lib/github.ts:86` | Fixed, 84c2f3a (phase 2). 422, "There's nothing to map in owner/repo …". Pictures alone still make a city |
| 35 | A new answer with no stops leaves the camera at the old answer's last stop | `components/explorer.tsx` | Fixed, e05e2e0 (phase 4). An answer with no stops on the map shows the whole city. Checked in Chromium after stop 6 of the first tour |
| 36 | `min.js` and `map` in the list of binary file endings can never match | `lib/files.ts:64` | Fixed, 93cc0e7 and 0ae7869 (phase 1). A test that failed first checks that every ending in the list can match; another shows minified files and source maps are still left out |
| 37 | An answer that wasn't saved still gets a number when it comes from memory | `lib/server/ai-route.ts:85` | Fixed, 6d5f9ec (phase 2). The cache remembers whether each result was saved. Also covers an answer the database didn't take |

### Checked and fine

- **Focus after the folder question.** Reported as lost after "Keep it on my computer". In Chrome, both before and
  after the fixes, focus goes to the answer's heading, so nothing was changed.
- **Scripts in pages:** no `dangerouslySetInnerHTML`; the badge can't run anything; Mermaid runs in strict mode.
- **Requests to other servers:** only fixed GitHub and Supabase addresses, never one taken from a visitor.
- **Secrets:** no key reaches the page (`NEXT_PUBLIC_` is unused); `.env` files are never sent; passwords and keys
  in other files are hidden before the AI sees them. Checked in Chrome with a fake key.
- **The AI can't make links** or run anything, whatever a project's files say to it.
- **Input:** the AI routes check their body with zod; `/api/analyze` checks its one field by hand. All answer 400 or
  413 with a plain message.
- **Packages:** `npm audit --omit=dev` finds no known holes.

## Second review

A fresh reader went through the whole diff and compared old and new code on the same inputs. It found five real
problems in the fixes themselves, all fixed with a failing test first:

| Problem in a fix | Fix |
|---|---|
| Counting AI answers only when the AI is asked let a visitor with none left still have files read from GitHub, and those pushed maps out of memory | 69de694 |
| The `/v4` fix renamed Go packages that really are called `v1` (`api/v1`) | 7c820de |
| A refused district name fell back to a plain name that could be taken too | 6b77cd6 |
| A bracket in a Package.swift comment (`// needs Foundation (for URL`) hid every target after it | a47b3cf |
| The shared-link picture still made maps outside the map limit | d571f06 |

It also found the speed tests too close to the old times (made strict in 5245157), and some wrong numbers and line
references in this file, now corrected. Its random comparisons of the old and new address and PHP patterns
(20,000 cases each) found no difference.

## Questions for you

1. ~~**Security headers.**~~ Answered no: no other site can show RepoPolis inside its own pages. Every page and
   answer carries a content security policy and four more headers (phase 5, 2a4ba6b). See
   [docs/reports/phase-5-security.md](docs/reports/phase-5-security.md).
2. ~~**Rate limits.**~~ Answered: the counts stay in each server's memory. Vercel writes the `x-forwarded-for` header
   itself, so a visitor can't fake it, and Google's own free limit stops what two copies of the server let through.
3. ~~**AI per visitor.**~~ Answered: lowered from 15 to 5 a minute in phase 2 (c2c8ccc). See
   [docs/reports/phase-2-server.md](docs/reports/phase-2-server.md).
4. ~~**Database size.**~~ Answered: all saved maps together stay under 300 MB, and the oldest go first (phase 5,
   cd5bc23). Answers stay. It needs `supabase/schema.sql` to be run once more.
5. ~~**Linter.**~~ Answered yes. ESLint with Next.js's settings and `npm run lint` came in phase 1 (a4f1387), with
   a GitHub workflow that runs every check (dc75ec3). See
   [docs/reports/phase-1-safety-net.md](docs/reports/phase-1-safety-net.md).
6. ~~**Map line.**~~ Answered yes: at most 10 maps wait, and the next visitor is told "busy, try again in a
   minute" (finding 11, phase 2, 249b308).
7. ~~**A file that isn't on the map.**~~ Answered yes: the city opens with "That file isn't in this city" (finding 24,
   phase 4, f1e9476). See [docs/reports/phase-4-page.md](docs/reports/phase-4-page.md).
8. ~~**Old Safari.**~~ Answered yes: browsers without `DecompressionStream` are asked to update (finding 26, phase 4,
   7563d7c).
9. ~~**This branch.**~~ Answered: merged and pushed to `main` (4e4ecae), before phase 1.

## Not verified

- **The real database.** Checked once, in phase 4 with the real key: one answer was saved and its short link opened
  in a fresh page. Another answer a minute before got a long link, because Supabase didn't answer within 5 seconds.
  Saved maps were only checked with the pretend database in the tests. Since then checked on the live site, in phase 6:
  saved maps and answers come back, and a short link opens in a private window.
- **Vercel.** Limits per running copy were not checked there. The 4.5 MB answer limit and the times were, in phase 6: a
  map of 6.5 MB arrives, because it's sent zipped.
- **Firefox, Safari and a real phone.** Every browser check ran in Chrome, also the ones at a phone's size.
- **The real folder dialog.** The browser checks hand the files to the page directly.
- **Going offline** and then opening `/folder`. Tried in phase 7 on the live site: with the connection gone, picking a
  folder on the start page says "The folder reader couldn't start. Reload the page and try again." The page stays, but
  reloading doesn't help without a connection.
- **The AI's failure paths with the real Gemini.** They were checked with a made-up key and a pretend AI in the tests.
  With the real key, only the main flows ran, a handful of free requests.
