# Phase 5: Security and getting ready for production

Branch `phase-5-security`, made from `main` (86e281f) on 26 December 2026. Nothing is pushed or merged.

**Goal:** protect visitors and the free limits before the site is shown around, and check the site in a real browser
with one command.

Your answers, given before any change:

| Question | Answer |
|---|---|
| 1. May other sites show RepoPolis inside their own pages? | No |
| 2. Share the rate-limit counts through the database? | No, keep them in memory |
| 4. How much of the database may saved maps use? | 300 MB of the 500 |
| A. (phase 4) Wait longer for the database's first call? | Yes, 10 seconds once, then 5 again |
| B. (phase 4) Let old browsers open what they can? | No, keep asking them to update |

Questions 2 and B need no change.

## What was done

| # | What | Result | Commit |
|---|---|---|---|
| Q1 | Security headers | Every page, answer and file carries five: a content security policy, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` (`lib/headers.ts`). A page may load things from this site and from GitHub's files only, and no other site can show it inside its own page. `next.config.mjs` became `next.config.ts`, so the settings are type-checked too | 2a4ba6b |
| A | The database's first call | The first call after 5 quiet minutes may take 10 seconds, and so may any that come while it still waits. All others keep 5. A database that's down costs one long wait, not one every minute | 8402ab3 |
| Q4 | Room for maps | After each new map, the database removes the oldest ones beyond 300 MB in all. Answers are never touched. Until the new SQL is run, the site keeps working and says so in its log | cd5bc23 |
| | Browser tests | `npm run e2e` builds the site, starts it twice (without and with the AI) and walks through it in the Chrome that's on the computer: 27 tests, about 20 seconds after the build. They run on GitHub too, for free | 806193f, 862f5be |

**Scripts inside the page are still allowed** (`'unsafe-inline'`). Next.js puts its own there. The stricter way gives
every page a new secret number, so no page could be built ahead of time, and the start page would be slower for
everyone. Scripts from other sites, and text run as code, are refused.

**The browser tests can't touch anything real.** The server they start gets a pretend internet: GitHub, Gemini and
Supabase are played by a file in the tests, and any other address is an error. With made-up keys in `.env.local`, the
server still started without them.

**They fail when they should.** With WebAssembly, GitHub's pictures and the embedding rule broken on purpose, 12 of
the 26 tests there were then failed, each for the right reason.

## Second review

A second review read the whole change afresh and tried it on a build of its own. It found no serious bug, and nothing
the site loads today that the new policy refuses. Four smaller problems, all handled:

| Problem | Fix | Commit |
|---|---|---|
| When the new cleanup failed, the server left a healthy database alone for a minute, so AI answers weren't saved | Only the cleanup itself waits a minute. The same goes for the older cleanup of maps past 30 days | 02f7c7d |
| The badge lost its own stricter policy, because the settings win over a route | The settings hold the badge's policy too: it may load and run nothing | d26dd84 |
| With the database's first call at its slowest, a slow AI answer could pass Vercel's 60 seconds, and the visitor would miss our own message | The AI gets 45 seconds for an answer, as it already had for its other tasks. Answers usually take 5 to 13 | 724ba7e |
| `npm run e2e` needs Node 22.18, but the README allows older versions | The README says so | with this report |

Left as it is: making a new map can pass 60 seconds too, but only when GitHub, the database and the download are all at
their slowest at once. The page then says it took too long, and the next try skips the database.

A test of the cleanup also failed about one run in ten, because of a chance built into the code (one save in 20 looks
for maps past 30 days). The tests now decide that themselves.

## Before and after

Node 24.15.0, npm 11.12.1, Windows 11, Chrome 159.

| Check | Before (86e281f) | After (724ba7e) |
|---|---|---|
| `npm ci` | passes, 0 known holes | 2 new packages for development only: Playwright and PGlite (a Postgres for tests). 0 known holes |
| `npm run typecheck` | passes | passes |
| `npm run lint` | 0 errors, 60 warnings | 0 errors, 60 warnings |
| `npm test` | 156 of 156 | 170 of 170 |
| `npm run selftest` | passes: 25 files, 18 roads, 24 read with tree-sitter, 0 by regex | the same |
| `npm run build` | passes | passes, with the same 40 parser files for the map routes |
| `npm run e2e` | didn't exist | 27 of 27 |

**The cleanup is quick.** On a Postgres inside a test, with 4,000 maps of 25 KB (100 MB): 4 to 10 ms when there's
nothing to remove, and 37 ms to remove 1,955 maps. The second review measured 17 to 38 ms with 12,000 maps (293 MB).

**Without a graphics card,** as on GitHub's machines, the browser tests take 1.7 minutes instead of 20 seconds. They
all passed that way too, and get longer time limits there.

## Checked in the browser

A production build in Chrome, by the new tests. Each one also fails when the page logs an error, or asks for anything
outside this site and the pretend GitHub.

| Flow | Without AI | With AI (pretended) |
|---|---|---|
| Start page: the city, an empty link, a real link | works | |
| First tour with the mouse and the arrow keys, to the end | works | |
| A question: answer, diagram, no match | works | answer, diagram, a box that leads to its file, a made-up file dropped |
| Copy tour link, open it as someone else | long link | short link, from the database |
| File from search, Show code, Escape, Back | works | |
| A picture's preview from GitHub | works | |
| A link to a file that isn't there, a repo and a page that don't exist | the right message | |
| List view, day and night, Share window with picture and badge | works | |
| An old browser | asked to update, nothing downloaded | |
| A picked folder: worker, WebAssembly, download of the map | works, nothing sent | nothing sent before the yes, no `.env` after it |
| District names, Explain, the AI being down | | works; the visitor is told and gets the map's answer |
| Another site showing RepoPolis, a script from another site | refused | |

`npm run dev` was checked too: the start page, a city and live reload work, with no errors.

## Not verified

- **The live site.** The headers were checked on `npm start`, not on Vercel. Look at them once after the deploy.
- **The new SQL on Supabase.** It ran on a real Postgres in the tests, with the same roles, but not on the real
  database: you run it yourself.
- **The browser tests on GitHub's machines.** They run for the first time after the push.
- **Vercel's own toolbar** on preview pages will most likely be refused by the new policy. Visitors never see it.
- **Firefox and Safari.** The browser tests use Chrome only.

## Questions for me

None new. Phase 1's two questions are still open: the React Compiler warnings, and what to do if the speed tests fail
now and then on GitHub's machines.

One step only you can do: run `supabase/schema.sql` again in Supabase. The site works before that, but maps have no
total limit yet.

## Next phase

Phase 6, live: mostly done with the deploy of 26 December. Left are the headers on the live site, the "Check it" list
in `docs/deploy.md`, and the times.
