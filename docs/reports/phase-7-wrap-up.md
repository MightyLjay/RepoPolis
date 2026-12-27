# Phase 7: Wrap-up

Branch `phase-7-wrap-up`, made from `main` (bfe1582) on 28 December 2026. Nothing of this branch is pushed or merged.

**Goal:** make `AUDIT.md`, `PROGRESS.md` and `README.md` match what's true now, and sum up all the phases.

**In short:** the audit of 22 and 23 December found 37 problems. All 37 are fixed and online at
https://repopolis-zeta.vercel.app; one part of finding 11 has no effect there (see "What's still open"). One step is left that only you can take: running `supabase/schema.sql` once more.

## All the phases

| Phase | What it was for | Findings | Report |
|---|---|---|---|
| Audit | Find and fix bugs in the whole project | 37 found, 17 fixed right away: 1 to 9 and 12 to 19 | [AUDIT.md](../../AUDIT.md) |
| 1. Safety net | A linter, and every check on GitHub at every push | 36, question 5 | [phase 1](phase-1-safety-net.md) |
| 2. Server | The right message for each failure, no work done twice, at most 10 maps waiting | 11, 20, 21, 34, 37, questions 3 and 6 | [phase 2](phase-2-server.md) |
| 3. Map | More imports lead to the right file, big projects are connected faster | 10, 27, 28, 29, 30, 33 | [phase 3](phase-3-map.md) |
| 4. Page | Small problems in the page and the 3D city | 22 to 26, 31, 32, 35, questions 7 and 8 | [phase 4](phase-4-page.md) |
| 5. Security | Security headers, a limit for saved maps, tests in a real browser | questions 1, 2 and 4 | [phase 5](phase-5-security.md) |
| 6. Live | Everything tried on the real site; three new problems found and fixed | | [phase 6](phase-6-live.md) |
| 7. Wrap-up | This report | question 9 | |

Between phases 5 and 6, five more things were fixed that a first-time visitor ran into (7facd78). They're in
[PROGRESS.md](../../PROGRESS.md).

## What was done in this phase

| What | Result |
|---|---|
| `AUDIT.md` | Every finding was checked again: its commit is in `main`, and its test is still there. 33 have a test. 7, 14 and 15 never had one and were tried again in Chrome; 18 only removed code that did nothing. A status at the top says so, and question 9 is answered |
| `PROGRESS.md` | The audit and the phases were missing. They're in now, with links. The older phases 1 to 4, in which the app was built, are called "building phase", so the two can't be mixed up |
| `README.md` | A new picture: the real 3D city answering a question about its own code, in place of a small drawing from when the project had 128 files. New: what it's built with, how it's checked, and three files the tables didn't name. It said Node 20 is enough, but the AI and diagram packages ask for 22 |
| `docs/accuracy.md` | Measured again, because the code reader changed after phase 3. The same results on all 15 projects |

## Before and after, over all phases

Node 24.15.0, npm 11.12.1, Windows 11.

| Check | Before the audit (dbaa36b) | After the audit (4e4ecae) | Now |
|---|---|---|---|
| `npm run typecheck` | passes | passes | passes |
| `npm run lint` | none | none | 0 errors, 60 warnings |
| `npm test` | 106 of 106 | 123 of 123 | 180 of 180 |
| `npm run selftest` | passes | passes | passes, same counts |
| `npm run build` | passes | passes | passes |
| `npm run e2e`, in Chrome | none | none | 34 of 34 |
| Known holes in packages | 0 | 0 | 0 |
| Checks on GitHub | none | none | run at every push: 7 of 7 runs passed |

| What was measured | Before | After | Where |
|---|---|---|---|
| A file made to hold up the server | 0.6 to 2.1 s | 3 to 42 ms | audit, 2 |
| Opening the search box of Signal's iOS app | 1.2 s | 0.3 s | audit, 8 |
| Opening a big map again (3.4 MB) | 34 ms | 0.3 ms | phase 2, 21 |
| Connecting a made-up Go project of 5,000 files | 7.3 s | 1.0 s | phase 3, 10 |
| Moving the mouse over a city with 100,000 roads | 5 ms each time | 0.001 ms | phase 4, 22 |
| The first picked folder, on the live site | 8 to 12 s | 2 to 6 s | after phase 5, phase 6 |
| Refusing a project that's too big (Linux), on the live site | 25 s | 7.4 s, the second time 1.4 s | after phase 5, phase 6 |

The live site's own times are in [phase 6's report](phase-6-live.md).

## Checked in the browser

In Chrome, driven by a script, on a build of `main` without keys, unless it says otherwise.

| Flow | Result |
|---|---|
| A new question during a tour; Back, a new question, Forward (1) | the new answer shows, no crash |
| Six quick clicks on buildings, straight after the mouse got there (7) | 6 of 6 open the right building |
| The right key on a district's bars during a tour (14) | the next bar is marked, the tour stays at stop 1 |
| A file's building open, then the window made as small as a phone's (15) | the building gets lower, and its roads start at the new roof |
| A question without a match, after a tour (35) | the whole city, no crash |
| Picking a folder without a connection, on the live site | the page stays and says "The folder reader couldn't start. Reload the page and try again." |
| The three fixes of phase 6, on the live site, right after its push | work: Flask's login question gets 3 stops, an early click on the first tour gets the AI's tour, a picked folder asks first |
| The five security headers of phase 5, on the live site | there |
| Vercel's log of the last 30 minutes | 0 errors, 3 warnings, all about `supabase/schema.sql` |

## What's still open

**One step for you:** run [`supabase/schema.sql`](../../supabase/schema.sql) again in Supabase's SQL Editor. The live
site's log still says that it's missing. Without it everything works, but saved maps have no limit in total.

**Never tried:** Firefox, Safari, a real phone, the browser's own folder window, a city link in a real chat app, and
many visitors at the same moment. Everything ran in Chrome.

**Known, and left as it is:**

- Gemini's free plan gives about 15 answers a minute to the whole site. After that, visitors are told so and get
  answers from the map.
- When a new version goes online, a start page that's open at that moment forgets the folder someone picks. So: no push
  shortly before or during a demo.
- Making a map can pass Vercel's 60 seconds, but only when GitHub, the database and the download are all slow at once.
- Without a connection, picking a folder advises to reload the page, which can't help then.
- On Vercel, a map is still made after its visitor has left (part of finding 11). The site only hears that a visitor
  left when `supportsCancellation` is on in a `vercel.json`, and there is none. See question 3.
- Scripts inside the page itself are allowed (`'unsafe-inline'`), because Next.js puts its own there. Scripts from other
  sites are refused. Phase 5's report says what the stricter way would cost.
- An old-style `.sass` file's `@import vars`, without quotes, isn't followed.
- Smaller points are under "Left as they are" in each phase's report.

**For later,** from `PROGRESS.md`: feedback from real users, and signing in with GitHub for private repos.

## Second review

A fresh reader checked every number and claim against the code, the history and the six earlier reports. The fix commits,
finding numbers and earlier measurements were right. These were not, and are corrected:

| What it said | What is true |
|---|---|
| All 37 findings work on the live site | Part of 11 doesn't, on Vercel. Confirmed in Vercel's documentation |
| A repo with nothing to show is downloaded again at every visit | Not since 7facd78: the refusal is remembered for a day |
| Node 20.19 is enough (README) | The AI and diagram packages ask for 22.12 or newer |
| 46 warnings come from the React Compiler's rules (also in phase 1's report) | 47 |
| Phase 6's fixes and phase 5's headers were nowhere noted as seen on the live site | They were seen there, and it says so now |

## Not verified

- **Node 22.** Everything ran on Node 24, here and on GitHub. The versions in the README come from what the packages ask for.
- Otherwise nothing new: this phase changes documents, a picture and one line of description in `package.json`, no code.

## Questions for me

| # | Question | Advice |
|---|---|---|
| 1 | The 60 warnings (phase 1). 47 of them come from rules for the React Compiler, which RepoPolis doesn't use. Rework the 3D scene and the panels for them? | No. Phases 2 to 6 added none. Let the check fail when a 61st appears (`eslint --max-warnings 60`) |
| 2 | The five speed tests (phase 1). Change them if they fail now and then on GitHub? | No. They passed in all 7 runs there |
| 3 | Let Vercel tell the site when a visitor has left (finding 11)? Vercel may then also stop the work halfway | No. The map is saved for the next visitor, and at most 10 can wait |
| 4 | "Explain in plain English" only when you press it, not at every click? | Keep it. It saves the free limit |
| 5 | The look: green highway signs, the island, the Overpass typeface. Do you like it? | |
| 6 | The dev log stops at 17 December, and "Changed or rewrote myself" is empty in all six entries. What did you change yourself? | Only you can fill that in |
| 7 | The "About" box of the GitHub page is empty. | Add one line and the site's address: it's the first thing a visitor of the repo sees |

## Next phase

None: this was the last one.
