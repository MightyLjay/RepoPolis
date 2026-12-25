# Phase 4: The page and the 3D city

Branch `phase-4-page`, made from `main` (5e0ae1f) on 26 December 2026. Nothing is pushed or merged.

**Goal:** fix the small problems in the page and the 3D city, and act on questions 7 and 8.

Your answers, given before any change: question 7, yes, say "That file isn't in this city" when a link names a file
that isn't on the map (#24); question 8, yes, ask old browsers to update (#26). Both are part of this phase.

## Findings covered

All eight were still open in `AUDIT.md`. Each fix has a test that failed first. The page has no test tool for React
components, so each fix moved the part that decides into a small function in `lib/` and tests that.

| # | Finding | Result | Commit |
|---|---|---|---|
| 22 | The map key counted every road again on each mouse move | The counts are kept per map (`lib/city/legend.ts`), and the key doesn't draw again when only the mouse moved. On a made-up map of 100,000 roads, each mouse move spent about 5 ms on them before (median 4.9 ms), and 0.001 ms after | 7223bb2 |
| 23 | A project with only pictures offered a first tour of "0 stops" | No "Take a first tour" button, and no tour in the search box's suggestions, when a project has no readme, code or tests. With the AI on, any file the AI may read is enough, since it can write that tour. A question that finds nothing to stop at says "This project has no code, tests or readme to stop at, so there's no tour." The check stops at the first file that fits: under 0.01 ms on a 20,000-file project, 1.4 ms on 20,000 pictures | ba27348, 8bcea2a |
| 24 (Q7) | A link naming a file that isn't on the map opened nothing, without a word | The city opens with a note: "That file isn't in this city: src/old.ts. It may have been moved or deleted, or be one of the files the map leaves out." A folder gets the same kind of note, and so does a pasted GitHub link to a file. A long name wraps, and the name is shown as text whatever it holds | f1e9476, d379b61 |
| 25 | The canvas used to check for 3D support kept its drawing context | The context is given back straight away, and the check is made once per visit. A page may hold about 16 of these contexts, and the browser drops the oldest when there are more, which can be the city's own | 620c4dc |
| 26 (Q8) | Safari before 16.4 can't unpack a city, and got a general error | "Your browser is too old to open this city. Please update it: Safari needs version 16.4 or newer, which comes with iOS 16.4 on an iPhone or iPad. Or open the link on a computer." Shown before anything is downloaded, without the Try again button, which couldn't help. Firefox before 113 gets the same | 7563d7c, f78c820 |
| 31 | The folder reader showed a general message instead of the real reason | A reason it can explain reaches the page, such as "None of the files in that folder could be read. Check that they still exist and that you may open them." A real surprise still gets the general message, with the details in the browser's console. A map too big to hand from the background thread to the page says so, instead of leaving the page waiting | 4b01fc1, 7800676 |
| 32 | The terminal version stopped at the first file it couldn't read | It carries on, counts the file as skipped, and names it at the end: "couldn't read 1 file: locked.js". Only a folder where no file can be read stops, with a message that says so. The build's demo city is read the same way, so a locked file can't stop the build either | 7ebef62 |
| 35 | After an answer with no stops, the camera stayed at the old answer's last stop | An answer with no stops on the map shows the whole city | e05e2e0 |

Code that moved so it can be tested, with no change in what it does: finding a place from a link
(`lib/city/places.ts`), loading a map (`lib/load-map.ts`), and the folder reader's work (`lib/folder-map.ts`; the
background thread's file now only passes messages).

## Second review

A second review read the whole change afresh. It found no serious bug, and five smaller ones, each now fixed with a
test that failed first:

| Problem | Fix | Commit |
|---|---|---|
| A pasted GitHub link to a file that isn't on the map was called a folder in the note | A name with an ending such as `.ts` counts as a file | d379b61 |
| A general question on a project with nothing to tour still answered "0 stops" | It says there's no tour, and why | 8bcea2a |
| With the AI on, a project of only documents or settings lost its first tour, though the AI could write one | The tour is offered when the AI has a file it may read | 8bcea2a |
| If the folder's map was too big to hand to the page, the page waited forever | The page is told, with a message | 7800676 |
| The old-browser message told iPhone users to try Chrome or Firefox, which use Safari's engine there and can't help | It names the Safari and iOS version, or a computer | f78c820 |

Left as they are:

- The build's demo city skips a file it can't read without saying so. It is made from this repo's own files, so this
  only matters on a machine where one of them is locked.
- The tests can't see the key skipping a redraw (`memo`) or the city page's wiring, only the functions they call.
- The camera's overview keeps its compass heading. The review traced it and found nothing that goes wrong.
- Question 8 rests on old browsers being unable to open any city. That isn't quite so: see question B.

## Before and after

Node 24.15.0, npm 11.12.1, Windows 11.

| Check | Before (5e0ae1f) | After (f78c820) |
|---|---|---|
| `npm ci` | 527 packages, 62 s, 0 known holes, the same 3 "overriding peer dependency" warnings as phase 1 | no package changed |
| `npm run typecheck` | passes | passes |
| `npm run lint` | 0 errors, 60 warnings | 0 errors, 60 warnings |
| `npm test` | 144 of 144 | 156 of 156 |
| `npm run selftest` | passes: 25 files, 18 roads, 24 read with tree-sitter, 0 by regex | the same |
| `npm run build` | passes | passes |

**A locked file (#32).** A folder of three files, one held open by another program with no sharing allowed (the way
Windows locks files), mapped with `npm run analyze -- --dir`. With `main`'s `lib/local.ts`: `EBUSY: resource busy or
locked`, exit code 1, no map. With this branch: 2 files and their road, "skipped: 1" and "couldn't read 1 file:
locked.js".

## Checked in the browser

A production build of the branch (`npm run build`, then `npm start` on port 3100) in the app's browser pane, which runs
Chromium.

**No AI key** (no `.env.local` in the worktree):

| Flow | Result |
|---|---|
| Start page | the demo city draws (140 buildings) |
| sindresorhus/ky example | the city opens; the map key shows "estimated, 1 road"; hovering shows each building's tooltip |
| First tour to stop 6, then "How does the zorblax quaffle work?" (#35) | "No file or function name matches your question", and the camera moves back to the whole city |
| `?file=source/old-file.ts` (#24) | the city opens with "That file isn't in this city: source/old-file.ts. …"; the address drops `?file=`, so a reload doesn't show it again; OK closes it |
| `?folder=nowhere/at-all` | "That folder isn't in this city: nowhere/at-all. …" |
| `?file=<script>alert(1)</script>/…` with a 150-character name | shown as text, and wraps inside the note |
| A pasted file link, `?ref=main/source/old-file.ts` (second review) | "That file isn't in this city: source/old-file.ts. …" |
| `?file=source/core/constants.ts` | the file opens, no note; Show code, Escape (focus back on Show code); no Explain button without a key |
| Open `hooks.ts` from search, then Back | Back closes the file and stays on the city |
| `DecompressionStream` removed from the page, then the pallets/flask example (#26) | the old-browser message, only "Pick another project"; no map was asked for |
| A picked folder of 3 pictures (#23) | a small city, no "Take a first tour" button, no suggestions in the search box; "How does this work?" gets "This project has no code, tests or readme to stop at, so there's no tour." |
| A picked folder of 4 code files and a `.env` | the first tour has 2 stops, README.md and index.js |
| Start page → folder city → start page → MightyLjay/RepoPolis, without reloading (#25) | no hidden canvas asked for a 3D context; only the two cities' own canvases did |
| List view, Share window and Escape, Day and Night | work |
| Badge, picture, a page that doesn't exist, a bad link to `/api/analyze` | 200 svg, 200 png, 404 page, 400 with a plain message |

The picked folders were handed to the page's folder input by a script, with the same `File` objects a browser gives;
the browser's own folder window can't be driven.

**The real key.** Your `.env.local` was copied into the worktree with a plain file copy, never opened, and deleted
straight after this run. 4 requests to Gemini at most:

| Flow | Result |
|---|---|
| sindresorhus/ky | the AI's district names arrive (`/api/names` 200) |
| Explain `constants.ts` | "The rule book: This file sets up basic rules and checks …" |
| "How does ky retry a failed request?" | a 3-stop tour written by the AI. "Copy tour link" gave a long link (`#tour=`), because the database hadn't answered (see below) |
| "How do hooks run before a request is sent?" | a 5-stop tour, saved; "Copy tour link" gave a short link (`?tour=2-…`), which opened in a fresh tab from the database with "Someone asked this and shared the answer" |
| A picked folder, "Keep it on my computer" | the map's own tour, no AI request |

**The database was slow once.** The server's log has one line: "Supabase didn't answer: The operation was aborted due
to timeout". One call to Supabase (Frankfurt) took more than 5 seconds, most likely because the free project had been
quiet. The server then leaves the database alone for a minute, so that AI answer wasn't saved and got a long link
instead of a short one, as #37 says it should. The next answer a minute later was saved. That is phase 2's code,
unchanged here: see question A.

No errors in the console in any flow, and none in the server's log apart from that line.

## Not verified

- **Firefox.** It isn't installed, and you chose to skip it.
- **A real old Safari.** #26 was checked in Chromium with `DecompressionStream` taken away, and with a test.
- **The real folder window, a folder file that can't be read in the browser, and a map too big to hand over (#31).**
  The folder window can't be driven by a script, and a browser can't be made to lock a file. Covered by tests.
- **#22 in the browser.** Whether the key draws again can't be seen from outside in a production build. The counting
  is covered by a test and timed above; skipping the redraw is `memo`, checked by reading.
- **More than 16 contexts (#25).** The browser dropping the city's own context was not reproduced; the check was.

## Questions for me

Lettered, so they don't mix with the numbered questions in `AUDIT.md`.

- **A. The database's time limit.** The server waits 5 seconds for Supabase and then leaves it alone for a minute.
  Today the first call after a quiet spell took longer than that, so one AI answer got a long link. Wait longer the
  first time (say 10 seconds), or keep 5 seconds so no visitor waits longer? This fits phase 5 or 6.
- **B. Old browsers, again.** `/api/analyze` already sends a plain, unzipped map to a browser that doesn't ask for a
  zipped one. So old Safari could open most cities after all, if the page asked that way. Two limits stay: a plain map
  over Vercel's 4.5 MB answer limit fails (Django's is 5.8 MB), and long `#tour=` links need the same unpacking. Keep
  "update your browser", as now, or make old browsers open what they can?

Phase 1's two questions are still open: the React Compiler warnings, and what to do if the speed tests fail now and
then on GitHub's machines.

## Next phase

Phase 5, security and getting ready for production: first your answers to questions 1 (may other sites embed
RepoPolis), 2 (shared rate-limit counts) and 4 (how much of the database maps may use).
