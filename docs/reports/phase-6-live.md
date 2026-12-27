# Phase 6: Go live

Branch `phase-6-live`, made from `main` (7facd78) on 28 December 2026. Nothing of this branch is pushed or merged.

**Goal:** check the site where visitors use it, https://repopolis-zeta.vercel.app, and write down the times and errors.

The site itself was put online on 26 December: Vercel (Hobby plan, functions in Frankfurt), Gemini and Supabase
(Frankfurt), all free. You made the accounts and pasted the keys. This phase checked version 7facd78, the one live now.

## The "Check it" list

| From `docs/deploy.md` | Result on the live site |
|---|---|
| Open `/pallets/flask` and ask "How does logging in work?" | **Went wrong.** The city opens, but the answer was "The project material does not show how logging in works", with no tour. Fixed on this branch, see below |
| Copy tour link, open it in a private window | works, with another question about Flask: the link is short, opens the same tour after 4.1 s, and says that someone shared it |
| Paste a city link in a chat app | the page and its picture were asked for by the names Slack, Discord, Messenger, WhatsApp, Telegram, LinkedIn and X use. Each gets the title, the text and a picture of 1200 × 630 (330 to 405 KB). Not pasted in a real chat |
| Share, copy the badge, paste it in the README | the button copies the right text. The badge is in the README on this branch, with a link to the live site |

## What was found and fixed

| What went wrong | Fix | Commit |
|---|---|---|
| Flask itself has no login, only "sessions". The app in its tutorial has one, but example folders were always left out, so the AI never got to read it. The site suggests this very question on Flask, and Flask is one of the three examples on the start page | When the project's own code only has words that mean the same, and an example app has the word itself, up to three of its files come along, right after the project's own best match. Its tests and documents stay out | 4ef82dd, ba1c929 |
| An answer that found nothing was saved in the database, so everyone after got it too | Only an answer with stops is saved. One without them that was saved before is asked again, and the better one takes its place | 7434710 |
| "Take a first tour" or a question in the first second got the plain answer without AI, and nothing said that there was a better one. The page asks the server whether there's an AI, and hadn't heard back yet | The click waits for that, 8 seconds at most, and shows that it's working. For a picked folder, the permission window still comes first | 42972dc, 9c97c99 |

With the real Gemini on a local copy, and no database so nothing was saved, the Flask question now gets a tour of three
stops: the login page, the code that checks the password, and the sessions.

## Times

From this computer to Frankfurt, on 28 December. The middle of 5 to 7 tries, with the lowest and highest, unless it
says otherwise.

| What | Time |
|---|---|
| Start page, the text of the page | 0.5 s (0.3 to 1.1) |
| City page, the text of the page | 0.6 s (0.6 to 0.7) |
| Start page in Chrome, first visit (3 tries) | headline after 1.8 s, city drawn after 5.1 s, 563 KB downloaded |
| Saved city in Chrome, first visit (3 tries) | city drawn after 4.7 s, 582 KB downloaded |
| A saved map | 0.6 s |
| A new map, once each | requests (100 files) 2.5 s, express (231 files) 2.1 s, django (5,082) 22 s, TypeScript (5,007) 27 s, React (5,063) 33 s |
| The same map again | 0.5 to 1.5 s |
| A new AI answer, once each | questions 2.9 to 5.6 s, explaining a file 2.6 s |
| A saved AI answer | 0.5 s |
| Picture for a chat app | new 3.5 to 5 s, after that 0.5 to 2.4 s |
| Badge | 0.6 s |
| A picked folder of 157 files, from choosing to the city | 2 to 6 s |
| Linux, refused as too big | 7.4 s, the second time 1.4 s |

Vercel stops a request after 60 seconds. The slowest map here took 33.

## Errors

- **Vercel's log** of the last 30 minutes, with all of this in it: no errors. One warning, five times: "The database has
  no clear_old_maps yet. Run supabase/schema.sql in it again."
- **In the browser:** no errors, except the notes Chrome itself makes about an answer of 404 or 422, where that is the
  right answer.
- **While a new version goes live,** a start page that's already open loads the next page afresh. A folder picked at that
  moment is forgotten, and the page says "No folder open". Picking it again works. It happened once, seconds after a
  push, and was repeated on purpose. Vercel's cure for it (skew protection) isn't in the free plan. So: no push shortly before or
  during a demo.

## Before and after

Node 24.15.0, Windows 11, Chrome 159.

| Check | Before (7facd78) | After |
|---|---|---|
| `npm run typecheck` | passes | passes |
| `npm run lint` | 0 errors, 60 warnings | 0 errors, 60 warnings |
| `npm test` | 177 of 177 | 180 of 180 |
| `npm run selftest` | passes | passes |
| `npm run build` | passes | passes |
| `npm run e2e` | 30 of 30 | 34 of 34 |

## Checked in the browser

On the live site, in Chrome driven by a script, each time as a new visitor.

| Flow | Result |
|---|---|
| Link on the start page to a city; an example, by touch on a phone's screen | works |
| First tour with the mouse and the arrow keys, 7 stops; on the phone's screen by touch, 4 stops | works |
| Search a file, Show code (1.4 s), Escape, Explain, Back | works |
| A question that has nothing to do with the project | the AI says so |
| A folder opened by its sign | works, 61 pictures a second |
| List view and back, a picture's preview | works |
| A file, a repo and a page that don't exist | the right message each time |
| All signs of an answer whole, night remembered, errors on the start page, a too big project | works, checked right after the push of 7facd78 |
| A picked folder with the AI | on a local copy with the real Gemini: nothing is sent before the yes, and the made-up password and `.env` aren't in what is sent |

## Second review

A second review read the change afresh and tried it in a browser with pretended answers. It found no leak of a folder's
code, and three bugs in the first version of the fixes, all repaired with a test that failed first:

| Problem | Fix | Commit |
|---|---|---|
| A question about a picked folder, asked before the page knew about the AI, disappeared once the visitor had chosen in the permission window | The question stays open until the choice is made | 9c97c99 |
| The same early question over a shared tour showed two panels, with the old answer on top | The old answer makes way at once | 9c97c99 |
| Many examples could push out the project's own code, and "auth" didn't count as "authentication" | At most three examples, never before the project's own best match. A shorter form counts as the word itself | ba1c929 |

Three smaller ones went along: a slow reply about the AI no longer turns it off until a reload, a question that names the
project ("in Flask") finds the example too, and an example's readme no longer counts as an example app.

Left as it is: a question the AI can't answer is asked again now and then, instead of never. It counts for the limit of
the visitor who asks. Answers with stops that were saved before stay as they were, also where the AI would now read
other files.

The four browser tests for early questions fail with the old code, as they should.

## Not verified

- **The three fixes on the live site.** They need the push first.
- **A real chat app.** Paste https://repopolis-zeta.vercel.app/MightyLjay/Barangay in a chat with yourself.
- **Firefox, Safari and a real phone.** Everything ran in Chrome.
- **The real folder window.** The script hands the folder to the page.
- **Many visitors at once.** Gemini's free plan allows about 15 requests a minute for the whole site. After that,
  visitors are told so, and get answers from the map.

## Questions for me

None new. One step only you can do: run `supabase/schema.sql` again in Supabase. Vercel's log shows that it hasn't been
run yet. The site works without it, but saved maps have no total limit.

## Next phase

Phase 7, wrap-up: bring `AUDIT.md`, `PROGRESS.md` and `README.md` up to date, and sum up all the phases.
