# Phase 2: The server

Branch `phase-2-server`, made from `main` (1ba2434) on 24 December 2026. Nothing is pushed or merged.

**Goal:** make `/api/analyze` answer every failure with the right status and a plain message, stop it doing the same
work twice, and settle questions 3 and 6 about the AI and map limits.

Your answers, given before any change: question 3, lower the AI answers to 5 a minute per visitor; question 6, yes,
cap the maps waiting at 10. So finding 11 is part of this phase.

## Findings covered

| # | Finding | Result | Commit |
|---|---|---|---|
| 20 | `/api/analyze` answered 422 for every failure and passed on the error's own text | Each failure the code can explain is now a `Problem` with a status: 400 bad link, 404 repo or branch not there, 422 empty or too big a repo, 429 too many maps, 502 GitHub failed or sent a damaged download, 503 GitHub is limiting us, 504 the download took too long. Anything else is a surprise: the visitor gets 500, "Something went wrong while making this map. Please try again in a moment.", and the details go to the server's log. The AI routes use the same check, so a map GitHub won't let us make no longer reads as "The AI's answer couldn't be used" | 9a58914 |
| 21 | `/api/analyze` zipped the whole map again on every visit | The zip is kept with the map in memory, one per name the map is opened by (a branch, a commit), for at most 4 names, and goes when the map does. A repeat visit: 34 ms before, 0.3 ms after (see below) | 7a40303, with d3e7cc1 from the second review |
| 34 | A GitHub repo with nothing readable opened an empty city | 422, "There's nothing to map in owner/repo. It has no code, web pages or pictures that RepoPolis can read." A repo of pictures alone still makes a small city | 84c2f3a |
| 37 | An answer that wasn't saved still got an answer number | The cache now remembers whether each result was saved, and only a saved answer gets the number its short link needs. This covered two cases: an answer about a commit from someone's copy of a repo, the second time (from memory), and an answer the database didn't take | 6d5f9ec |
| Q3 | 15 AI answers a minute per visitor | Now 5. Gemini's free plan allows about 15 a minute for the whole site. The day limits stay at 150 per visitor and 1,000 for everyone. `docs/deploy.md` says 5 | c2c8ccc |
| 11 (Q6) | Maps waited in a line with no limit, and a map whose visitor gave up was still made | At most 10 wait; the next visitor gets 503, "RepoPolis is busy making other maps. Try again in a minute.", without being charged a map. Each route passes its request's signal (a flag that ends when the visitor closes the page) on to the line: a map leaves the line, and is never downloaded, once everyone waiting for it has left | 249b308, with 249a17c and 46ac92e from the second review |

Every fix has a test that failed first. One older test, "wrong requests and AI problems give clear answers", sent all
its AI requests from one pretend visitor and ran into the new limit of 5 before its checks of AI failures; those two
checks now have a visitor of their own and check the same things (c2c8ccc).

## Second review

A fresh reader went through the whole diff, ran the tests, and tried the waiting line, the cache and the error
checks with scripts of its own, including two copies of the server files side by side. It found no wrong status and
no error text reaching a visitor. It found three real problems and two smaller ones, all fixed with a test that failed
first:

| Problem | Fix |
|---|---|
| When the visitor who started a map left while it waited, a second visitor waiting for the same map lost its place, and could be told the line was full without ever leaving | 249a17c. Shared work counts everyone waiting for it, and the map leaves the line only when the last of them has gone. The visitor who left stops waiting straight away |
| The cache's "start it again after someone else's limit" used `instanceof`, which fails when the error comes from another route's copy of the files. This was there before the phase, on a line the phase rewrote | d1ba8ea |
| One map kept a zip for every branch name it was opened by: 300 names of a 4,000-file map held 23.5 MB | d3e7cc1, at most 4 per map |
| A visitor told "busy" was still charged one of their 30 new maps a minute | 46ac92e |
| The mark that tells our errors apart showed up as an extra line in the server's log | 4eb55e9 |

Left as they are, with the reason:

- **A repo with nothing to map is downloaded again on every visit (#34).** The refusal isn't remembered, so each visit
  downloads it again; the old empty city was remembered. Each visit counts as a new map for that visitor (30 a
  minute), so one visitor can't make it cost much. Remembering refusals would need a new kind of cache entry.
- **No `Retry-After` header** on the two 503 answers. The page doesn't read it; the message says when to try again.
- **A share picture for a visitor who left** is still drawn, as a card without a city, for nobody. It's cheap.

The same reader then checked the five fixes alone, with scripts of its own: visitors leaving and joining with the line
nearly full, an AI answer waiting for a map, retries, and warnings about rejected promises or too many listeners.
It found no bugs. Four smaller points are left for later:

- If everyone waiting for a map leaves before it reaches the line, and someone new asks for it a moment later, the
  newcomer starts it again from the beginning: about 140 ms instead of 60.
- A visitor who has already left can still start a map and be charged for it.
- An AI answer is still asked of Gemini when everyone waiting for it has left and its map was already in memory.
  This was there before the phase.
- In rare cases a failed zip can make a newer one be zipped again.

## Before and after

Node 24.15.0, npm 11.12.1, Windows 11.

| Check | Before (1ba2434) | After |
|---|---|---|
| `npm ci` | 527 packages, 26 s, the same 3 "overriding peer dependency" warnings as phase 1 | no package changed |
| `npm run typecheck` | passes, 6 s | passes |
| `npm run lint` | 0 errors, 60 warnings | 0 errors, 60 warnings (the same ones, all in `components/`) |
| `npm test` | 125 of 125, 4.1 s | 136 of 136, 3.3 s (11 new tests) |
| `npm run selftest` | passes: 25 files, 18 roads, 24 read with tree-sitter, 0 by regex | passes, the same counts |
| `npm run build` | passes, 17 s | passes |
| `npm audit --omit=dev` | 0 known holes | 0 known holes |

**A repeat visit to a big map (#21).** A made-up project of 4,000 JavaScript files in 40 folders gives a map of
3.4 MB of JSON (0.19 MB zipped; it repeats itself, so it zips better than a real map, about 18 times instead of
about 10). Pretend GitHub, on this laptop with nothing else running, 30 repeat visits after the first, three runs:

| | Median | Fastest | Slowest |
|---|---|---|---|
| Before | 33.6 to 33.9 ms | 32.3 ms | 40.2 ms |
| After | 0.3 ms | 0.2 ms | 0.7 ms |

The first visit (download and map) took about 1.3 s both times. The kept zip adds about a tenth of a map's size to
memory, and only while that map is in memory.

## Checked in the browser

A production build of the branch (`npm run build`, then `npm start`) in the browser pane, with no AI key and no
database. Done twice, before and after the second review's fixes (the last on 4eb55e9), with the same results.

| Flow | Result |
|---|---|
| Start page, then the sindresorhus/ky example | the city opens; `/api/analyze` 200 |
| Reload the city | opens again from memory, with the kept zip; 200 |
| A repo that doesn't exist (`/repopolis-nobody-xyz/no-such-repo-123`) | "Couldn't find … Check the link, and that the repo is public.", Try again; 404 (was 422) |
| A branch that doesn't exist (`/sindresorhus/ky?ref=no-such-branch-xyz`) | "sindresorhus/ky has no branch or tag called …"; 404 (was 422) |

No errors in the console apart from the browser's own notes about the two 404s, and none in the server's log.

**The visitor leaving (#11).** Dropping a map from the line depends on Next.js ending a request's signal when the
visitor closes the page. A throwaway route on a production build, never committed, showed it does: the signal ended
1,007 ms after `curl --max-time 1` gave up, with the reason `ResponseAborted`, and a request that stayed ran its full
8 seconds.

## Not verified

- **The busy message and leaving the line on a real server.** Both need 3 maps being made and more waiting at the same
  moment, which means many big real downloads from GitHub. The tests cover both with a pretend GitHub that holds
  downloads back; the real server was checked only for the signal they depend on.
- **A real empty repo, and a real repo with nothing readable.** Covered by tests with pretend GitHub only.
- **Vercel.** Whether its servers end the signal the same way when a visitor leaves. Phase 6 can check this.
- **The real database and the real Gemini.** As in the audit, the answer numbers (#37) were checked with the pretend
  database and a pretend Gemini.

## Questions for me

None new from this phase. Phase 1's two questions are still open: the React Compiler warnings, and what to do if the
speed tests fail now and then on GitHub's machines.

## Next phase

Phase 3, map accuracy and speed: run `npm run accuracy` first and keep its table.
