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
