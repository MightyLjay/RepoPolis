# Dev log

What was built, what I decided, and which problems were known at the time.

## 2026-12-16

**Built**
- Fixed tree-sitter, which had never read a single file. Three things were wrong: `Language` was read before `init()` created it, Next.js rewrote the code that finds the `.wasm` files, and those files weren't included in the Vercel build. Regex had quietly covered for all of it.
- Made the self-test fail when tree-sitter doesn't read every file it has rules for. Before, it only checked the roads, so it passed while tree-sitter was broken.
- GitHub links to folders, files and README tabs now work. Downloads use codeload, because the GitHub API allows only about 60 an hour per address and Vercel sites share addresses.
- Added folder mapping that runs in the browser, in a background thread.
- Fixed the page: clearer errors, landmarks for Go projects, and file details that work by touch and keyboard.
- Added roads for page links, images, fonts, video and audio. HTML and CSS are now read by tree-sitter. Page and image names inside other code become estimated roads, and only when the file exists.
- Checked four real website repos: 362 exact addresses connected, and none went anywhere a browser wouldn't. 28 didn't connect: 25 point to files that aren't in the repo, and 3 to file types we skip.
- Started `PROGRESS.md` to track what's done and what's next.

**Decided by me**
- RepoPolis maps any code folder, not only GitHub repos.
- Picked folders stay on the person's computer. AI features may use them only after a clear warning and their OK.
- The map should also show links between web pages, images and media, and functions inside files.

**Known problems**
- Flask: 43 of 218 roads go to a test file named `flask.py` instead of the real Flask package.
- Grouped imports are missed in Rust (`use crate::{a, b}`) and PHP.

## 2026-12-16, later: phases 2 to 4

**Built**
- The 3D city: districts, streets, four kinds of buildings, roads that bend over the rooftops, day and night, search, a list view, and a start page with a live city of this app's own code.
- Better map data: functions inside files, grouped imports in Rust and PHP, monorepos, and files that use each other without an import. Measured on 13 real projects ([docs/accuracy.md](docs/accuracy.md)). This fixed both known problems of the entry above.
- Questions, explanations, diagrams and guided tours. Without an AI key, questions are answered from the map.
- Sharing: tour links, a README badge, and a picture of every city.
- Extra time on the 3D look: a building style per folder, street lamps, sailboats, a beach, and a glow around the buildings in an answer.
- A test of the production build. It found that the picture route was missing tree-sitter's files, which would have gone wrong only on Vercel.

**Decided by me**
- Build all phases in one go, keep questions for later, and track everything in `PROGRESS.md`.
- Spend the time left over on the 3D city.

**Chosen for me, and I kept it**
- A file is explained when you press a button, not on every click.
- The look: an island, green highway signs, the Overpass typeface.

**Known problems**
- Never tried with the real Gemini, the real Supabase, or on Vercel. The tests used pretend versions.
- Never tried in Firefox, Safari or on a real phone.
- One run of the folder test looked stuck. Later runs (78 of them) all finished, so it was most likely slow.

## 2026-12-16, after that: buildings you can look into

**Built**
- A folder opens into one building with a file on every floor, and a file opens into its functions.
- Detail that appears when you come closer: doors, window frames, shutters, awnings, roof tiles, and rooms behind the windows. The rooms aren't real 3D. The graphics card works out what you'd see through each window, so 5,000 buildings cost no extra memory.
- A new way of zooming that heads for what's under the mouse and stops in front of it.
- Found while testing: in the newest Chrome, closing the code window broke the page. Scrolling returns a promise there, and React took it for a clean-up function.

**Decided by me**
- Buildings should be detailed when you zoom in on them or click them.
- Clicking a folder's building, such as "App pages", should show its files as floors.

**Known problems**
- The same as in the entry above: no real Gemini, Supabase or Vercel yet, and no Firefox, Safari or real phone.

## 2026-12-16, the "to improve" list

**Built**
- Folders that look like tool output but hold real pages (`vendor`, `dist`, `build`) are on the map when a page links to them.
- Swift, Dart and Astro are read by tree-sitter now. Kingfisher, a Swift project, went from 6 roads to 679.
- Kotlin projects for several platforms lead to the right version of a file, and Java and Kotlin tests are connected to what they test.
- Updated to Next.js 16, which removed 2 security warnings, and checked the production build again.

**Decided by me**
- Work through the whole "to improve" list before calling it done.

## 2026-12-16, testing it hard

About 50 weak spots found and fixed. The full list is in [PROGRESS.md](PROGRESS.md). What I'd tell someone about it:

**Built**
- Memory: mapping a TypeScript project took about 3 GB, more than a free server has. The cause was the JavaScript engine, which spends gigabytes on speeding up a big language file it only needs for a second. With that switched off it takes about 130 MB, and one combined search per language in place of many made reading faster. (Re-measured on 22 Dec with `npm run memory`: shadcn-ui/taxonomy 2.9 GB without the fix, 131 MB with it.)
- Hostile projects: crafted files could crash the reader for everyone, keep it busy for minutes, or unpack from 1.7 MB to 1.5 GB. Now every step has a limit, and what's left out is said on the page.
- The page works without 3D, remembers what's open when you press Back or reload, and recovers when the 3D code doesn't arrive.
- The filter that hides passwords from the AI knows 29 of the 30 ways of writing them that I tried.
- Visitor limits count only work that costs something. 40 visitors opening one city at once take one download.
- Walked through with only a keyboard, checked every screen with an accessibility tester, and tried slow phones, slow networks and no network.

**Decided by me**
- We were ahead of schedule, so use the time: no rushing, test it hard, and turn each weakness into a strength.

**Known problems**
- Still never tried: the real Gemini, the real Supabase, Vercel, Firefox, Safari and a real phone.
- A password inside a function call, like `login("me", "secret")`, isn't recognized. (Fixed the next day.)
- A browser test with a picked folder stopped halfway once in Edge, and 33 runs after it were fine. The cause isn't known.

## 2026-12-17: closing four small gaps

**Built**
- Passwords in function calls, like `login("me", "secret")`, are hidden from the AI too. The hard part was leaving normal code alone: `router.post("/login", login)`, `getSecret("API_SECRET")` and error messages stay as they are.
- Web pages have floors now: the header, menu, each section and form, named by their id or heading. A page without a script used to say "We can't list the functions in HTML files yet."
- SCSS and Less are read exactly, with the CSS grammar, after the few things it doesn't know are moved aside. It found 10 imports the old text search missed, and none of the ones in comments.
- Swift was slow because of a bug in the Swift grammar itself: it kept one number in memory it didn't own, so only the first Swift file was read right. The rest came out with hundreds of mistakes and up to 50 times slower. The grammar is repaired as it loads, by changing two small pieces of it, and only when they are exactly as expected. Kingfisher takes 1.1 seconds instead of 7.2.

**Decided by me**
- Close the four gaps found after testing, before going online.

**Known problems**
- Still never tried: the real Gemini, the real Supabase, Vercel, Firefox, Safari and a real phone.

## 2026-12-18 to 2026-12-30: checked, fixed and online

**Built**
- The site is live at https://repopolis-zeta.vercel.app, with the real Gemini and the real Supabase. The entries above still say these were never tried.
- An audit of the whole project found 37 problems, and all 37 are fixed. They're listed in [AUDIT.md](AUDIT.md), and each round of fixes has a report in [docs/reports](docs/reports).
- Security: headers that limit what the page may load and run, a limit on the maps kept in the database, and limits on how many maps and AI answers one visitor can ask for.
- Every push is checked on GitHub: types, lint, tests, the production build, and a walk through the site in a real browser.
- Every file has one plain sentence that says what it's for. You see it in the city and in a searchable list, and the AI can explain a whole folder at once.

**Decided by me**
- The name: RepoPolis.
- No other website may show RepoPolis inside its own page.
- Saved maps together stay under 300 MB, and the oldest go first.
- The server runs in Frankfurt, next to the database.
- Try the site the way a first-time visitor would, after all tests had passed. That found five more problems, and all five are fixed.
- Explain what each file is for, because a big project is hard to follow even when it's your own.

**Known problems**
- Never tried in Firefox, in Safari or on a real phone.
- The free database pauses after about a week without visitors. The site still works then, but new maps and answers aren't saved.
