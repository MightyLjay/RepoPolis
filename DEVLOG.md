# Dev log

One entry per session: what was built, what I decided, and what I changed or rewrote myself.

## 2026-12-16

**Built (with AI help)**
- Fixed tree-sitter, which had never read a single file. Three things were wrong: `Language` was read before `init()` created it, Next.js rewrote the code that finds the `.wasm` files, and those files weren't included in the Vercel build. Regex had quietly covered for all of it.
- Made the self-test fail when tree-sitter doesn't read every file it has rules for. Before, it only checked the roads, so it passed while tree-sitter was broken.
- GitHub links to folders, files and README tabs now work. Downloads use codeload, because the GitHub API allows only about 60 an hour per address and Vercel sites share addresses.
- Added folder mapping that runs in the browser, in a background thread.
- Fixed the page: clearer errors, landmarks for Go projects, and file details that work by touch and keyboard.
- Added roads for page links, images, fonts, video and audio. HTML and CSS are now read by tree-sitter. Page and image names inside other code become estimated roads, and only when the file exists.
- Checked four real website repos: 362 exact addresses connected, and none went anywhere a browser wouldn't. 28 didn't connect: 25 point to files that aren't in the repo, and 3 to file types we skip.
- Started `PROGRESS.md` to track what's done and what's next.

**Decided by me**
- RepoAtlas maps any code folder, not only GitHub repos.
- Picked folders stay on the person's computer. AI features may use them only after a clear warning and their OK.
- The map should also show links between web pages, images and media, and functions inside files.

**Changed or rewrote myself**
- _To fill in._

**Known problems**
- Flask: 43 of 218 roads go to a test file named `flask.py` instead of the real Flask package.
- Grouped imports are missed in Rust (`use crate::{a, b}`) and PHP.

## 2026-12-16, later: phases 2 to 4

**Built (with AI help)**
- The 3D city: districts, streets, four kinds of buildings, roads that bend over the rooftops, day and night, search, a list view, and a start page with a live city of this app's own code.
- Better map data: functions inside files, grouped imports in Rust and PHP, monorepos, and files that use each other without an import. Measured on 13 real projects ([docs/accuracy.md](docs/accuracy.md)). This fixed both known problems of the entry above.
- Questions, explanations, diagrams and guided tours. Without an AI key, questions are answered from the map.
- Sharing: tour links, a README badge, and a picture of every city.
- Extra time on the 3D look: a building style per folder, street lamps, sailboats, a beach, and a glow around the buildings in an answer.
- A test of the production build. It found that the picture route was missing tree-sitter's files, which would have gone wrong only on Vercel.

**Decided by me**
- Build all phases in one go, keep questions for later, and track everything in `PROGRESS.md`.
- Spend the time left over on the 3D city.

**Chosen for me, still to confirm**
- A file is explained when you press a button, not on every click.
- The look: an island, green highway signs, the Overpass typeface.

**Changed or rewrote myself**
- _To fill in._

**Known problems**
- Never tried with the real Gemini, the real Supabase, or on Vercel. The tests used pretend versions.
- Never tried in Firefox, Safari or on a real phone.
- One run of the folder test looked stuck. Later runs (78 of them) all finished, so it was most likely slow.

## 2026-12-16, after that: buildings you can look into

**Built (with AI help)**
- A folder opens into one building with a file on every floor, and a file opens into its functions.
- Detail that appears when you come closer: doors, window frames, shutters, awnings, roof tiles, and rooms behind the windows. The rooms aren't real 3D. The graphics card works out what you'd see through each window, so 5,000 buildings cost no extra memory.
- A new way of zooming that heads for what's under the mouse and stops in front of it.
- Found while testing: in the newest Chrome, closing the code window broke the page. Scrolling returns a promise there, and React took it for a clean-up function.

**Decided by me**
- Buildings should be detailed when you zoom in on them or click them.
- Clicking a folder's building, such as "App pages", should show its files as floors.

**Changed or rewrote myself**
- _To fill in._

**Known problems**
- The same as in the entry above: no real Gemini, Supabase or Vercel yet, and no Firefox, Safari or real phone.
