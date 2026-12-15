# Progress

What we're doing, what's finished, and what to improve. Tick a box when the work is tested and pushed.

## Doing now

Nothing right now. The next item is at the top of "Next in phase 1".

## Finished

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

## Next in phase 1

- [ ] Fix flask's wrong roads: 43 go to a test file named `flask.py`
- [ ] Read grouped imports in Rust (`use crate::{a, b}`) and PHP
- [ ] Understand a project that imports itself by name (gin, ky)
- [ ] Read path aliases from `tsconfig.json`, and link packages inside a monorepo
- [ ] Try about 10 repos in different languages and write down the accuracy
- [ ] Unit tests for the resolver
- [ ] List the functions inside each file (the biggest piece, so it comes last)

## To improve

- [ ] Test the real folder window and dragging a folder in, in Chrome and Firefox
- [ ] Show broken links: pages and images a site points to that don't exist
- [ ] Draw page links, imports and media roads differently in the 3D city
- [ ] Websites that keep files in folders named `vendor`, `dist` or `build`: we skip those today
- [ ] Show PDFs and minified scripts that pages link to
- [ ] Add tree-sitter rules for PHP, Kotlin and Swift
- [ ] Decide whether saving maps in Supabase belongs in phase 1
- [ ] Choose one name: the GitHub repo is RepoPolis, the app says RepoAtlas

## Later phases

- [ ] **Phase 2, 3D city (weeks 4–7):** fly around, click buildings, 60fps on a mid-range laptop
- [ ] **Phase 3, AI layer (weeks 8–10):** plain-English names, explanations, diagrams and guided tours
- [ ] **Phase 4, sharing and launch (weeks 11–12):** tour links, README badge, feedback from real users
