# Progress

What we're doing, what's finished, and what to improve. Tick a box when the work is tested and pushed.

## Doing now

- [ ] Phase 3: names, explanations, questions and guided tours

## Finished: phase 2, the 3D city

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
- [x] Speed: one frame takes 1.2 ms for flask (236 files) and 2.7 ms for React (5,055 files) on a laptop with built-in AMD graphics. 60fps allows 16.7 ms
- [x] The first page download is 123 kB. The 3D code loads after it
- [x] Fix: after the dev server reloaded, tree-sitter stopped working and every road became an estimate

## Finished: phase 1, map data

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
- [x] Measure accuracy on 13 projects ([docs/accuracy.md](docs/accuracy.md))

## To improve

- [ ] Test the real folder window and dragging a folder in, in Chrome and Firefox (tested so far: everything after the window, with a folder made by a script)
- [ ] Try the city in Firefox and Safari, and on a real phone (tested so far: Chrome, and Chrome pretending to be a phone)
- [ ] Update Next.js to 16: version 15 has 2 known security warnings that don't affect this app much, but the fix is a big update
- [ ] Websites that keep files in folders named `vendor`, `dist` or `build`: we skip those today
- [ ] Show PDFs and minified scripts that pages link to
- [ ] Read Swift, Dart and Astro with tree-sitter (the Swift grammar crashes Node, Dart's is too new)
- [ ] Kotlin projects for several platforms: pick the right version of a file
- [ ] Decide whether saving maps in Supabase belongs in phase 1
- [ ] Choose one name: the GitHub repo is RepoPolis, the app says RepoAtlas

## Later phases

- [ ] **Phase 3, AI layer (weeks 8–10):** plain-English names, explanations, diagrams and guided tours
- [ ] **Phase 4, sharing and launch (weeks 11–12):** tour links, README badge, feedback from real users
