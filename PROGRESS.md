# Progress

What we're doing, what's finished, and what to improve. Tick a box when the work is tested and pushed.

## Doing now

Nothing is half done. The audit's 37 findings are fixed and its seven phases are finished. [The last report](docs/reports/phase-7-wrap-up.md) sums them up.

One step only you can take: run `supabase/schema.sql` once more in Supabase, which keeps saved maps under 300 MB. On 28 December the site's log still asked for it.

## Finished: what is each file for?

A project has many files, and nobody wants to open them all. Now every file has one plain sentence that says what it's for.

- [x] One click, "What is each file for?", lists all files folder by folder, in the order to read them: the top folder, the project's own code, then tests and documents. A box finds a file by its name or its purpose
- [x] The sentence also shows when you point at a building, at the top of a file's panel, and under each floor of an open folder
- [x] Where the author wrote the purpose at the top of the file, you read their own words, and the panel says so. Tried on 12 public projects with 2,589 files: every file got a sentence, 565 of them the author's
- [x] It needs no AI. With a key, one click lets the AI explain a folder in plainer words, 40 files at a time, in about 4 seconds. It's sent names and connections, not code. For a folder on your computer it asks first
- [x] 5,063 files (React) take under a tenth of a second
- [x] The start page also downloaded the city page's code, for its logo alone. Now it doesn't: 206 kB instead of 233

## Finished: the audit and its seven phases

[AUDIT.md](AUDIT.md) lists what was found on 22 and 23 December. (The phases 1 to 4 further down this page are the ones the app was built in, before that.)

- [x] The audit: 37 findings, 17 of them fixed right away
- [x] Phase 1, [safety net](docs/reports/phase-1-safety-net.md): a linter, and a check of everything on GitHub at every push
- [x] Phase 2, [the server](docs/reports/phase-2-server.md): the right message for each failure, at most 10 maps waiting, 5 AI answers a minute per visitor
- [x] Phase 3, [the map](docs/reports/phase-3-map.md): more imports lead to the right file, and big Go projects are connected seven times faster
- [x] Phase 4, [the page](docs/reports/phase-4-page.md): eight small problems in the page and the city
- [x] Phase 5, [security](docs/reports/phase-5-security.md): security headers, a limit for saved maps, and tests that walk through the site in Chrome
- [x] Phase 6, [live](docs/reports/phase-6-live.md): everything tried on the real site
- [x] Phase 7, [wrap-up](docs/reports/phase-7-wrap-up.md): these documents, and a new picture in the README

## Finished: phase 6, live

The site is at https://repopolis-zeta.vercel.app. Everything was tried there, with the real Gemini and the real Supabase. Times and details: [docs/reports/phase-6-live.md](docs/reports/phase-6-live.md).

- [x] "How does logging in work?" on Flask, the question the site itself suggests there, was answered with "the project doesn't show that". Flask has no login, but the app in its tutorial does. Such an example app is now found when the project's own code doesn't have what is asked
- [x] An answer that found nothing was saved for everyone after. Now it isn't, and one that was saved before is asked again
- [x] "Take a first tour", clicked in the first second, gave the plain tour without AI. The click now waits until the page knows whether there's an AI

## Finished: five things a visitor ran into

Found by using the live site like someone who sees it for the first time.

- [x] The sign of an answer's stop could be cut off at the edge of the screen. The camera left room for the buildings, not for their signs, which keep their size however far away it stands. Now it makes room for both, on a laptop and on a phone
- [x] The first folder took 8 to 12 seconds with nothing but "Reading the folder…". The code reader now loads while you're still choosing, everything a folder needs loads at the same time, and the button counts the files. With the live site's delays copied on a local one, it takes 3 seconds after choosing
- [x] The choice between day and night is remembered, also on the start page. The night that comes with an answer isn't
- [x] An error on the start page pushed the whole card up, so the next click could miss. Each error now stands under what it's about, and nothing above it moves
- [x] Linux was refused after 25 seconds, with a "Try again" that couldn't help. When a download takes more than 2 seconds, the server asks GitHub how much code there is, and refuses after 5 to 6. A second try is answered at once. GitHub answers that question about 60 times an hour, and after that it takes as long as before

## Finished: four small gaps

- [x] Passwords inside a function call, like `login("me", "secret")` or `jwt.sign(data, "secret")`, are hidden from the AI too. 8 more ways of writing them are tested, and 10 normal lines that look like them are left alone
- [x] Web pages have floors: their header, menu, sections, forms and other parts, named by id, heading, label or class (`section#pricing`, `section "Our team"`, `form /join`), with the functions of their scripts in between. Before, a page without a script had no floors. HTML, Vue, Svelte and Astro
- [x] SCSS and Less are read exactly. There's no grammar for them, so they're read with the CSS grammar after the few things it doesn't know are moved aside. On Bootstrap and Less's own tests it found every import the old text search found, except ones in comments, plus 10 the text search missed
- [x] Swift is fast. The cause was a bug in the Swift grammar: it kept its one number in memory it didn't own, so every Swift file after the first was read with hundreds of mistakes, up to 50 times slower. It's repaired when the grammar loads. Kingfisher takes 1.1 seconds instead of 7.2, and Signal's iOS app (1.5 million lines) is read in full instead of hitting the 25-second limit

## Finished: weak spots, biggest first

Found by testing strange and hostile projects, and by a fresh look at every file.

Reading code:

- [x] One crafted file could stop the code reader for every visitor (20,000 times `a<` took 2 GB of memory and crashed it). It starts again by itself now, very nested files are only searched, and no file gets more than 5 seconds
- [x] A file full of blank lines, or of quotes that never close, kept the text search busy for 26 seconds. Now everything tried takes under one
- [x] Reading a big project kept other visitors waiting until it was done
- [x] Go: `import "x/codec"` on one line got the wrong short name, so its uses weren't found
- [x] Rust: the project's name was missed when a list came before it, or when the library has its own name
- [x] Big projects lost whole folders while thousands of sample files for tests stayed. React now shows React itself

The server:

- [x] Memory: mapping a normal TypeScript project took about 3 GB (shadcn-ui/taxonomy: 2.9 to 3.1 GB), and a free server has 2. Now it takes about 130 MB, and React, with 5,063 files, stays under 250 MB. `npm run memory -- shadcn-ui/taxonomy` measures it, and `--without-fix` shows the old number
- [x] One message with 40,000 slashes in the link froze the server for a second, and a longer one for minutes
- [x] The time limit for reading didn't count everything: a crafted project could take 94 seconds
- [x] A 1.7 MB download could unpack to 1.5 GB in memory
- [x] A crafted link could make the server ask GitHub for 5,000 downloads
- [x] A picked folder: passwords in common notations slipped past the filter for AI, and so did files like `prod.env`
- [x] A commit from someone's fork looks as if it belongs to the original project
- [x] Folders called `env`, `build` or `target` were left out, also when they hold real code
- [x] When the database is slow or down, visitors got an error instead of a city
- [x] Maps in the database weren't reused, and a map made in a hurry was kept for good
- [x] A file called `Foo.constructor` broke a whole folder
- [x] One visitor could use up the free limits of the AI and the database
- [x] Opening a saved city or answer counted for a visitor's limit. A school class shares one internet address, so the 16th student in a minute got no AI. Now only new work counts: 40 visitors at once took one download and one AI request
- [x] The server's memory dropped the oldest city first, also when it was the most popular one
- [x] `Feature` and `feature` are different branches, and a branch with a `#` opened the wrong one
- [x] Imports of `.d.ts` files had no road
- [x] A road to a package could end at its types file, where its real code was on the map as well
- [x] A pasted link to a file opened the city, but not at that file
- [x] C#: `using System.Threading.Tasks` could lead into the project's own folders. Newtonsoft.Json got 394 roads it missed
- [x] C#: measuring again showed that a small helper inside .NET's own `System` gave wrong roads. 15 in Dapper and 39 in Newtonsoft.Json are gone
- [x] At night, the marked line in the list of floors was hard to read

The page:

- [x] Without 3D (old phones, some work laptops), files, folders, answers and tours opened nowhere
- [x] The Back button left the city instead of closing what was open, and a reload forgot the open place
- [x] If the 3D view fails or stops later, the page broke or went blank without a word
- [x] The signs on the start page look clickable and did nothing
- [x] Asking a question with a file open, or from the list, showed no sign that it was working
- [x] Low windows (a phone on its side, 200% zoom): the map key couldn't be closed and the panel had one line of text
- [x] The keyboard lost its place after closing a panel or finishing a tour
- [x] Search: the marked result could be out of sight or gone, a chosen function wasn't shown, and Enter cut off Japanese and Chinese typing
- [x] A function past line 3,000 opened the top of the file
- [x] A second tour link in the same tab did nothing
- [x] One unreadable file stopped a whole folder
- [x] The keyboard's focus ring was hard to see by day
- [x] Opening a file from another file's panel started at the bottom of the new one
- [x] Python, TypeScript and React files had nearly the same blue, the key left out colours, and "Every road" didn't say when it shows only part
- [x] Long function names: in the city only their start was shown, which was the same on every floor. Now a floor shows the function's own name, and long names break at a dot, an underscore or a capital
- [x] On a bad connection the 3D code could go missing, and "try again" didn't help until a reload. It tries again by itself now
- [x] Opening a project while offline ended on the browser's own error page
- [x] The code window couldn't be scrolled with the keys until you found it with Tab
- [x] Screen readers: the start page read all the signs before the form, the list had no headings for its districts, and nothing was said when an explanation arrived
- [x] On small phones and low windows, buttons broke into two lines and the open key touched the tour button
- [x] Small: drawing went on behind the code window, a white flash in the dark theme, a tooltip below the window, the tour bar over the key

## Questions for you

Nothing waits on them. Still open: 5, 6 and 7.

1. ~~**AI key:**~~ Answered: a free key from https://aistudio.google.com/apikey is in `.env.local`. With the real Gemini, Flash took 23 to 42 seconds per question, so the default is now Flash-Lite, at about 5 to 13 seconds.
2. ~~**Supabase:**~~ Answered: a free project in Frankfurt keeps the maps and answers, and tour links are short.
3. ~~**Vercel:**~~ Answered: the site is live, and every push to `main` updates it.
4. ~~**Name:**~~ Answered: RepoPolis, the same as the GitHub repo. "Polis" is Greek for city.
5. **Explain button:** a file is explained when you press "Explain in plain English", not on every click, to save the free limit. Keep it that way?
6. **Look:** green highway signs, the island, the Overpass typeface. Do you like the direction?
7. **Dev log:** what did you change or rewrite yourself? That part is still empty in every entry, and the log stops at 17 December.

## Finished: buildings you can look into

- [x] Click a folder's sign: its buildings make way for one open building, and every floor is a file. The most used files are at the top
- [x] Click a file: its building opens too, and every floor is a function. Click a floor to see its code
- [x] The name of each floor hangs beside it. Pointing at a floor, its name or its line in the panel marks all three
- [x] 20 floors at most (9 on a phone). The floor below them says how many more there are, and clicking it lists them all
- [x] A folder that's too big for one building has a floor per subfolder, and each of those opens in turn. Escape goes up one level
- [x] The up and down keys walk through the floors, and Enter opens one
- [x] Up close, every building has doors, window frames, sills, shutters or awnings, roof tiles, and rooms with people behind the glass
- [x] Scrolling goes to what's under the mouse and stops in front of it. Before, it could take you under the street
- [x] Scrolling, dragging and pinching also work when you start on a sign
- [x] A file used by many others no longer disappears behind its own roads: they're thinner, and see-through in front of the open building
- [x] Fix: in the newest Chrome, closing the code window broke the page
- [x] Checked by a script in Chrome: opening and closing folders and files, on a big and a phone-sized screen
- [x] Speed: 1.6 ms per frame for flask, 2.8 close up and 1.9 with a folder open. React takes 3.7, and 4.8 with a folder open

## Finished: testing the production build

Walked through by a script in Chrome, the way a visitor would use it. The last two full walks had no failures.

- [x] Without any keys: start page, first tour, diagram, code, questions, tour link, share window, list, unknown repo, and Django's big map
- [x] With a pretend Gemini and a pretend Supabase: short tour links work, and asking the same question again costs no AI request
- [x] A picked folder: nothing is sent before the OK, no secrets after it, and nothing about it is stored. One run looked stuck and was stopped. 78 more runs all finished, so it was most likely slow: two other tests were running at the same time
- [x] Fix: the picture route was missing tree-sitter's files. On Vercel, a link preview would have made a poor map and kept it
- [x] Fix: a long file path made the side panel wider than its frame
- [x] Explanations, notices and the current tour stop have a warm tint now, in place of a coloured bar down one side
- [x] Fix: two files with the same name looked the same in diagrams and tours. Now they read "flask/app.py" and "sansio/app.py"

## Finished: making the 3D city look better

- [x] Every folder has its own building style: 4 kinds of offices and 4 kinds of towers. They fill the same box, so height and width keep their meaning
- [x] Street lamps with pools of light, cars with headlights, and a night in which you can still see the roof colours
- [x] Buildings in an answer throw a warm glow on the street, and the lamps dim so they stand out
- [x] A beach, sailboats, round trees in the streets and pointed ones around the city, zebra crossings, and a soft shadow under every building
- [x] The first view shows the whole island
- [x] Speed after all that: 1.4 ms per frame for flask and 3.6 ms for React (5,055 files), on built-in AMD graphics. 60fps allows 16.7 ms
- [x] Fix: maps over 4.5 MB (Django's is 5.8 MB) would have failed on Vercel. They're sent zipped now, at a tenth of the size

## Finished: building phase 4, sharing

- [x] Tour links: repo, commit and tour, so a link still fits after the code changes
- [x] With Supabase a link is short. Without it the whole tour is packed into the link, and the page says its text could have been edited
- [x] README badge, "Explore this repo as a city"
- [x] A picture of every city at night, which chat apps and social sites show next to a link
- [x] A Share window with the picture, links and badge
- [x] Tried on 9 more projects, from 23 to 5,082 files. Fixed what that showed: odd readmes, poor example questions, and huge repos being downloaded completely before they were refused
- [x] A guide for putting it online ([docs/deploy.md](docs/deploy.md))
- [x] Put it online
- [ ] Collect feedback from real users

## Finished: building phase 3, names, explanations, questions and tours

- [x] Ask a question: night falls, the buildings that matter light up and the rest sink, so nothing hides them
- [x] An answer in plain English with a diagram. Click a box in the diagram to fly to its file
- [x] A guided tour with numbered stops, captions, and the arrow keys to walk on
- [x] "Take a first tour", and example questions that fit the project
- [x] "Explain in plain English" for any file, with a comparison from everyday life
- [x] Plain-English names for the folders
- [x] Works without AI too: questions are then answered from the names and roads on the map
- [x] A picked folder asks before anything goes to Google. Checked: nothing is sent before the OK, and `.env` files, passwords and keys aren't sent after it either
- [x] File names the AI makes up are dropped, and the diagram can't contain scripts or links
- [x] Results are remembered per commit, and each visitor can only ask so often
- [x] Tried with a real Gemini key on Barangay: folder names, "How does a help request reach the staff dashboard?" (5 stops in order, with a diagram) and Explain. It said staff see a request "instantly", but the dashboard checks every 30 seconds, so the prompt now only allows "instant" when the code pushes updates

## Finished: building phase 2, the 3D city

- [x] Lay out districts, streets and buildings from the map data (same repo, same city every time)
- [x] Draw buildings, streets, parks, trees, cars and the sea, with day and night
- [x] Four building shapes: offices and towers for code, houses for documents, workshops for settings, billboards for media
- [x] Roads between folders, every road, or only the roads of the file you clicked. Colours for imports, page links and media, dashes for estimates
- [x] Zoomed far out, each district becomes one block in its main language's colour
- [x] Click a building: facts, the functions inside as floors, who uses it, and its code behind "Show code"
- [x] Search for a file, folder or function and fly there
- [x] The camera finds a side from which the building can be seen, and never goes through walls
- [x] Start page with a live city of this app's own code
- [x] Every repo has its own address, like GitHub: `/pallets/flask`
- [x] Works on a phone, with the keyboard only, with less motion, and as a list without 3D
- [x] The first page download is 206 kB, zipped. The 3D code loads after it. `npm run size` measures it after a build
- [x] Fix: after the dev server reloaded, tree-sitter stopped working and every road became an estimate

## Finished: building phase 1, map data

- [x] Download and unpack a GitHub repo
- [x] Build the map data: files, districts and roads
- [x] Make tree-sitter read the code (it had never run before)
- [x] Make the self-test fail if tree-sitter stops working
- [x] Accept any GitHub link: folders, files and README tabs
- [x] Avoid GitHub's limit of about 60 downloads an hour
- [x] Refuse repos that unpack to a huge size
- [x] Pick or drop any folder on the page, read in the browser and never uploaded
- [x] Page fixes: clearer errors, landmarks for Go projects, details by touch and keyboard
- [x] Roads for links between web pages
- [x] Buildings and roads for images, fonts, video and audio
- [x] Read HTML and CSS with tree-sitter, so website roads are exact
- [x] Connect Python and Express code to the HTML pages it shows (estimated)
- [x] Mark each estimated road, not only whole files
- [x] Fix wrong roads to files that only share a name (flask, sinatra)
- [x] Read grouped imports in Rust and PHP
- [x] Understand a project that imports itself by name (`package.json`, `go.mod`, `Cargo.toml`, `composer.json`)
- [x] Follow `tsconfig.json` shortcuts and packages inside a monorepo
- [x] Connect files that use each other without an import: Go, C#, Ruby, Java, Kotlin, PHP (estimated)
- [x] Tree-sitter for PHP, Kotlin, Scala, Vue and Svelte
- [x] List the functions and classes inside each file
- [x] List links to pages and images that don't exist
- [x] Measure accuracy on 13 projects, now 15 ([docs/accuracy.md](docs/accuracy.md))

## To improve

- [x] Find out why one run of the folder test got stuck. 78 more runs, up to 4 at a time, all finished. The old run was sharing the computer with two other tests and its messages were held back, so it was most likely slow
- [x] Try it on Vercel, with the real Gemini and the real Supabase
- [ ] Test the real folder window and dragging a folder in, in Chrome and Firefox (tested so far: everything after the window, with a folder made by a script)
- [ ] Try the city in Firefox and Safari, and on a real phone (tested so far: Chrome, Edge, and Chrome pretending to be a phone, also a slow one)
- [x] Update Next.js to 16.5, which removes the 2 security warnings. It uses a new bundler (the program that packs the code for the browser), so the production build was checked again: every page, picked folders, and AI with a pretend Gemini
- [x] Websites that keep files in folders named `vendor`, `dist` or `build`: the ones a page links to get a building. A repo with nothing but a finished website in `dist` is read like any other
- [x] Show PDFs and minified scripts that pages link to. They're on the map by name and size, and never opened
- [x] Read Swift, Dart and Astro with tree-sitter. A newer engine reads Dart, a grammar from another package reads Swift, and an Astro file is read as TypeScript on top and HTML below. Kingfisher (Swift) went from 6 roads to 679
- [x] Kotlin projects for several platforms: pick the right version of a file. Shared code was connected to the version for Java, which can't happen in Kotlin
- [x] Java and Kotlin tests are connected to the classes they test, which need no import. Gson got 155 more roads
- [x] A project that takes more than 25 seconds to read is finished with a quick text search, and the map says so. Before, the server would have given up on it (found with Signal's iOS app, 1.5 million lines)

## Later

- [ ] Sign in with GitHub, for private repos
