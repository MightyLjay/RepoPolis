# RepoPolis

[![Explore this repo as a city](https://repopolis-zeta.vercel.app/badge/MightyLjay/RepoPolis.svg)](https://repopolis-zeta.vercel.app/MightyLjay/RepoPolis)

Explore any codebase as a 3D city. Paste a GitHub link, or pick any code folder on your computer, and walk through it.

**Try it: https://repopolis-zeta.vercel.app**

![This project as a city at night. The question "How does a GitHub link become a city?" is answered with three lit buildings, the roads between them, a short text and a diagram](docs/city.jpg)

*RepoPolis explaining its own code. [Open this city](https://repopolis-zeta.vercel.app/MightyLjay/RepoPolis).*

- **Buildings** are files. Taller means more lines, wider means more files use it, and each row of windows is a function.
- **Districts** are folders near the top of the repo. Big ones are split into their subfolders automatically.
- **Roads** show which file uses which: imports, links between web pages, pages that ask the server for something, and pages showing images. Roads found by searching text instead of reading the code properly are marked as estimates.
- **Images, fonts, video and audio** are small buildings. They're never opened, only listed.

**Look inside.** Click a folder's sign and its buildings make way for one open building, where every floor is a file. Click a floor to go into that file: now the floors are its functions and classes, or, in a web page, its parts (the header, each section, each form), and clicking one shows its code. In a very big folder, a floor can also be a subfolder, which opens the same way. The arrow keys work too, and the Back button closes what you opened. Scroll up to any building to see its doors, its window frames and the rooms behind the glass.

**Know what every file is for.** Click "What is each file for?" and every file gets one plain sentence, folder by folder, with a box that finds a file by its purpose. Where the author wrote it at the top of the file, you read their own words. The rest is worked out from the file's name, what's inside it and what it's connected to. One more click lets the AI put a whole folder in plainer words. The same sentence shows when you point at a building or open it.

**Ask it something.** Type "How does logging in work?" and night falls over the city. Only the buildings that matter stay lit, a diagram shows how they work together, and a guided tour flies you from one to the next with a caption at each stop. Any file can be explained in plain English, with a comparison from everyday life.

**No 3D? No problem.** The list view shows the same map as text and simple bars, and opens the same files, answers and tours. Everything works with only a keyboard.

**Share it.** The address always leads to the place you have open. Every answer has a link that opens the same tour on the same version of the code. Links to a city show a picture of it in chat apps, and there's a badge for your README.

**Built with** Next.js, React, TypeScript, three.js, tree-sitter (reads code the way a compiler does), Google's Gemini, Supabase and Vercel. All of it runs on free plans.

## Run it

You need Node.js 24 (tested), or 22.13 or newer in the 22 series: the AI and diagram packages ask for 22.12, and ESLint for 22.13. `npm run e2e` needs 22.18 or newer, and Chrome.

```bash
npm install
npm run selftest        # maps a small sample repo in 9 languages and checks every road
npm test                # unit tests
npm run e2e             # builds the site and walks through it in Chrome. GitHub, Gemini and Supabase are pretended
npm run lint            # checks the code with ESLint, using Next.js's settings
npm run dev             # open http://localhost:3000, then paste a GitHub link or pick a folder
```

Every repo has an address like GitHub's: `http://localhost:3000/pallets/flask`.

From the terminal:

```bash
npm run analyze -- https://github.com/sindresorhus/ky
npm run analyze -- pallets/flask
npm run analyze -- --dir ../any-folder-on-your-computer
```

Each run saves `maps/<owner>-<repo>.json`.

**Optional settings:** copy `.env.example` to `.env.local`. Everything works without it, except where this table says otherwise.

| Setting | What it adds |
|---|---|
| `GOOGLE_GENERATIVE_AI_API_KEY` | AI names, explanations and answers, using Google's Gemini. The free plan is enough. Without it, questions are answered from the names on the map |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Keeps results, so a commit that was mapped or explained before doesn't have to be done again. Run `supabase/schema.sql` first, and again when it changes |
| `GITHUB_TOKEN` | Only needed if GitHub starts limiting your downloads. Use a token that can't read private repos |

**Your own folders stay on your computer.** The page reads a picked folder in your browser and never uploads it. If the site has an AI key, it asks before sending anything to Google, and it never sends files that usually hold secrets, such as `.env`. Passwords and keys in other files are replaced by "[hidden]" first. That filter knows the usual ways to write them down, but no filter catches everything.

## How it works

| File | Job |
|---|---|
| `lib/branches.ts` | Asks GitHub which commit a branch is at, so a map we made before doesn't have to be made again |
| `lib/map-github.ts` | From a GitHub link to a finished map, within the time a server gets |
| `lib/github.ts` | Downloads the whole repo as one `.tar.gz` (one request, not one per file) |
| `lib/kept-out.ts` | Finds what a project keeps out of its downloads with `export-ignore`, fetches the files it can, and tells about the rest |
| `lib/tar.ts` | Unpacks it a little at a time, with no extra packages, so a big repo never fills the memory |
| `lib/folders.ts` | Tells the folders that tools made, like `node_modules`, from a project's own folders with the same name. Leaves out instructions that people install for a coding tool, and a tool's working copies of the project. Keeps the names of libraries, built files and PDFs in case a page links to them |
| `lib/copied-libraries.ts` | Tells a copy of a library, such as jQuery or CKEditor, from a project's own files for the browser |
| `lib/reference-pages.ts` | Knows the folders with pages that a tool made from the code, such as Javadoc and Doxygen |
| `lib/file-routes.ts` | Knows which page is at which address in Remix, React Router, TanStack and Expo, where the name of a file says so |
| `lib/jobs.ts` | The job of a class or file in well-known toolkits: a controller in Laravel, a repository in Spring, the forms of a Django site |
| `lib/files.ts` | Leaves out lockfiles and binaries, recognizes images and other media, and picks the most telling files when a project has too many |
| `lib/urls.ts` | Finds the pages, styles and media that HTML, CSS and other code point to |
| `lib/java-web.ts` | Websites made with Java: which class answers which address, and which classes the code in a JSP page uses |
| `lib/requests.ts` | Which file of the server answers when a page asks for an address like `/api/orders` |
| `lib/server-addresses.ts` | Which addresses a server in Java, Kotlin, Python, PHP, C# or Go takes |
| `lib/answering.ts` | Which files have a part in answering requests: the list of addresses, what runs first, and the code that answers |
| `lib/showing.ts` | What people see of a project: its pages, windows and screens, and the layouts around them |
| `lib/page-parts.ts` | The parts of a web page in plain words, such as a menu or a form called "login" |
| `lib/saving.ts` | Which files save the data: what connects to the database, what the data looks like, and what reads and writes it |
| `lib/pages-by-name.ts` | Websites made with ASP.NET and Ruby on Rails: which page a controller shows, and which parts and code a page uses |
| `lib/php-by-name.ts` | Websites made with CodeIgniter, or with PHP and the same folders: which models, helpers and pages a file loads by name, and which code answers an address |
| `lib/languages.ts` | Works out each file's language, plus the tree-sitter queries and regex fallbacks for imports |
| `lib/parser.ts` | Reads imports with tree-sitter. Where tree-sitter can't, it uses regex and marks the file `"parsedBy": "regex"` (estimated) |
| `lib/parser-node.ts`, `lib/parser-browser.ts` | Tell the parser where tree-sitter's files are: on disk, or by URL |
| `lib/gdscript.ts` | Reads the functions in a script of Godot (a program for making games) line by line, because there are no tree-sitter rules for it here |
| `lib/sql.ts` | Which tables of the database a file adds to, changes or deletes from, by the SQL in its code |
| `lib/php-pages.ts` | Websites in plain PHP: whether a file is a page, a part that pages share, or something that happens without a page, and where the links in a shared menu start |
| `lib/visual-basic.ts` | The same for programs in Visual Basic, and which windows and shared pieces of code their files use by name |
| `lib/grammar-fixes.ts` | Repairs a bug in the Swift grammar as it loads, which made every Swift file after the first slow and wrong |
| `lib/folder.ts`, `lib/folder-map.ts`, `lib/folder-worker.ts` | Read a picked folder and map it in a background thread in the browser |
| `lib/resolve.ts` | Turns `"../utils"` or `app.models` into a real file in the repo, or an outside package name |
| `lib/project.ts`, `lib/source-sets.ts` | Read a project's own settings, and know which Java and Kotlin folders see each other, so imports lead to the right file |
| `lib/analyze.ts` | Builds the final map: files, districts, roads, stats |
| `lib/opening.ts` | Finds what the author wrote at the top of a file about what it's for, and skips licences and notes for tools |
| `lib/symbols.ts`, `lib/names.ts` | List the functions inside each file (and the parts of a web page), and connect files that use each other without an import |
| `app/api/analyze/route.ts` | `POST /api/analyze` with `{ "url": "…" }` returns the map |
| `lib/problem.ts` | The problems we can explain to a visitor, each with its own status. Anything else gets a general message, and the details go to the server's log |
| `lib/headers.ts` | The security headers: what a page may load, and that no other site can show RepoPolis inside its own pages |
| `scripts/copy-wasm.ts`, `scripts/make-demo.ts` | Prepare tree-sitter's files and the start page's city. Run by themselves before `dev` and `build` |

The 3D city is split in two. The maths knows nothing about 3D libraries, so it can be tested without a browser:

| File | Job |
|---|---|
| `lib/city/treemap.ts`, `lib/city/layout.ts` | Divide the ground into districts and plots (a squarified treemap) and size the buildings |
| `lib/city/roads.ts` | Choose which roads to draw, and bend each one over the rooftops |
| `lib/city/framing.ts`, `lib/city/picking.ts` | Work out where the camera should stand, and which building is under the mouse |
| `lib/city/floors.ts` | Open a folder or file into floors: what goes on which floor, how high it is, and which buildings have to make way |
| `components/city/geometry.ts`, `buildings.ts`, `ground.ts`, `road-mesh.ts`, `traffic.ts` | Draw it. All buildings of one shape are a single draw call, and their windows are painted by the graphics card |
| `components/city/open-building.ts` | Draws the opened building with its furniture, people and roof garden, in one draw call |
| `components/city/street-life.ts`, `glow.ts` | Street lamps, sailboats, soft shadows, and the light on the ground around an answer |
| `components/city/scene.tsx`, `camera.tsx`, `signs.tsx` | Put it together: light, time of day, camera and the signs above the districts |
| `app/page.tsx`, `components/demo-city.tsx` | The start page with its form, and the small city beside it, which comes after the form |
| `components/city/load-scene.ts`, `scene-coming.tsx`, `scene-guard.tsx` | Load the 3D code while the map is being made, show a sign until it's there, try again on a bad connection, and show the list if it fails |
| `components/explorer.tsx` | The page around the city: search, panels, map key and list view |

Questions, explanations and tours:

| File | Job |
|---|---|
| `lib/purpose.ts` | Says in one sentence what each file is for, without AI: the author's words first, then a well-known name, then what's inside |
| `lib/famous-files.ts` | The names that mean the same in every project, such as `package.json` or `App.config`, with a sentence for each |
| `components/file-guide.tsx`, `components/explain-folder.tsx` | The list of all files with their purpose, and the button that lets the AI explain a folder |
| `lib/copies.ts` | Knows which files are the same in more than one folder, so that a tour shows such a file once |
| `lib/reading.ts` | Chooses the stops of a first tour for a project that people read, such as a book or a guide |
| `lib/translations.ts` | Finds documents that are there in more than one language, so that an answer shows each of them once |
| `lib/starter-readmes.ts` | Knows the readme that a toolkit such as Vite puts in every new project, which says nothing about the project |
| `lib/starter-tests.ts` | Knows the sample test that a toolkit such as Laravel or Flutter puts in every new project, which tests nothing of the project |
| `lib/front-door.ts`, `lib/starting.ts` | Find the file where a project starts, and answer "Where does the app start?" |
| `lib/platforms.ts` | Know the files that Flutter puts in every app, so they don't answer questions about the app itself |
| `lib/running.ts` | Answer "How do I run it?" with the steps, what the project needs and where it starts |
| `lib/relevant.ts`, `lib/local-answer.ts` | Find the files a question is about, and answer from the map alone when there's no AI |
| `lib/own-questions.ts` | Makes example questions out of the names in a project: `add_patient` gives "How is a patient added?" |
| `lib/ai/context.ts` | Picks the few parts of the code the AI gets to see. For a picked folder this runs in the browser |
| `lib/secrets.ts` | Skips files that hold secrets, and takes passwords and keys out of the rest |
| `lib/ai/tasks.ts`, `lib/ai/model.ts` | What we ask the AI, and the shape its answer must have. Change the provider in `model.ts` |
| `lib/tour.ts` | Checks every answer: files that aren't on the map are dropped. Also writes the Mermaid diagram, so the AI never writes diagram code |
| `lib/server/` | Remembers results, limits how often one visitor can ask, keeps the line of maps waiting to be made, and runs the AI routes |
| `components/use-address.ts` | Keeps the open place in the address, for Back, reload and links |
| `components/use-guide.ts` | Ties it together on the page: asking permission, asking the AI, and falling back to search |

Sharing:

| File | Job |
|---|---|
| `lib/share.ts` | Makes and opens tour links. A saved answer gets a short link. Otherwise the tour is packed into the link itself |
| `app/api/tour/route.ts` | Returns a saved answer. It can't save anything, so nobody can publish their own answer as ours. The question is the asker's own words, and the page says so |
| `lib/badge.ts`, `app/badge` | The README badge, `/badge/owner/repo.svg` |
| `lib/city/postcard.ts`, `app/picture` | The picture of a city, `/picture/owner/repo`. It's drawn without a graphics card, because servers don't have one |

Tree-sitter reads JavaScript, TypeScript, Python, Go, Java, Kotlin, Scala, Rust, Ruby, PHP, Swift, Dart, C, C++, C#, HTML, CSS, SCSS, Less, Vue, Svelte and Astro. SCSS and Less have no grammar of their own, so they're read as CSS after the few parts CSS doesn't know are moved out of the way. If a grammar fails to load, that language falls back to text search too, and so does the rest of a project that takes more than 25 seconds to read.

## The map data

`lib/types.ts` defines the format. The 3D city and the AI layer both read it:

```jsonc
// example values
{
  "repo": { "owner": "sindresorhus", "name": "ky", "commit": "…" },
  "stats": { "files": 42, "edges": 97, "estimatedFiles": 0 },
  "districts": [{ "path": "source", "label": "", "files": 18, "lines": 2400 }],
  "files": [{ "path": "source/core/Ky.ts", "lines": 380, "importedBy": 6, "parsedBy": "tree-sitter" }],
  "edges": [{ "from": "source/index.ts", "to": "source/core/Ky.ts", "kind": "file", "type": "import", "estimated": false }]
}
```

`label` stays empty: AI names are made after the map and kept apart from it. Use `commit` as the cache key: the same commit always gives the same map.

## How it's checked

- **On every push,** GitHub runs the type check, the linter, the unit tests, the build, and tests that walk through the site in Chrome, on four machines at once ([the workflow](.github/workflows/ci.yml), [its runs](https://github.com/MightyLjay/RepoPolis/actions)).
- **Accuracy** is measured on 15 public projects in 13 languages: [docs/accuracy.md](docs/accuracy.md).
- **An audit** of the whole project found 37 problems: [AUDIT.md](AUDIT.md). 17 were fixed right away and the rest in seven phases, each with a report: [docs/reports](docs/reports).

## Put it online

[docs/deploy.md](docs/deploy.md) explains it step by step, with free plans only.

## Progress

See [PROGRESS.md](PROGRESS.md) for what's finished, what's next and what to improve.
