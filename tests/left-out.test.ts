// Files that aren't read, but get a building because a page links to them.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildRepoMap } from "../lib/analyze.ts";
import { BINARY_EXTENSIONS, isOnlyABuild, isSupporting, isTest, LIMITS, skipsFile } from "../lib/files.ts";
import { chooseFiles, mayBeLeftOut, walk, type Folder } from "../lib/folders.ts";
import { readFileList, readHandle, type PickedFolder } from "../lib/folder.ts";
import { answerFolder, mapPickedFolder } from "../lib/folder-map.ts";
import { readLocalFolder } from "../lib/local.ts";
import type { CodeParser } from "../lib/parser.ts";
import { nodeParser } from "../lib/parser-node.ts";
import { planCity } from "../lib/city/layout.ts";
import { highlightsTour } from "../lib/local-answer.ts";

/** What a browser hands over after someone picks a folder. */
const picked = (project: Record<string, string>) =>
  Object.entries(project).map(([path, text]) => Object.assign(new File([text], path.split("/").pop()!), { webkitRelativePath: `site/${path}` }));

async function mapPicked(project: Record<string, string>) {
  const folder = await readFileList(picked(project));
  const files = await Promise.all(folder.files.map(async ({ path, file }) => ({ path, content: await file.text(), bytes: file.size })));
  return buildRepoMap({ repo: { source: "local", name: "site", ref: "" }, files, skipped: folder.skipped, leftOut: folder.leftOut }, nodeParser);
}

const SITE = {
  "index.html": `<link rel="stylesheet" href="vendor/bootstrap/bootstrap.min.css">
    <script src="vendor/jquery.min.js"></script><script src="js/app.js"></script>
    <a href="docs/price list.pdf">Prices</a><a href="docs/gone.pdf">Gone</a><img src="dist/logo.png">
    <script type="module">import { go } from "./vendor/three/three.module.js"; go();</script>`,
  "js/app.js": "export const a = 1;",
  "vendor/bootstrap/bootstrap.min.css": "a{}", "vendor/bootstrap/unused.min.css": "a{}", "vendor/jquery.min.js": "x()", "vendor/three/three.module.js": "export const go = 1",
  "docs/price list.pdf": "%PDF", "docs/secret plans.pdf": "%PDF", "dist/logo.png": "png", "dist/app.js": "y()",
  "node_modules/left/pad.js": "z()",
};

test("libraries, built files and PDFs get a building when a page links to them, and only then", async () => {
  const map = await mapPicked(SITE);
  assert.deepEqual(map.files.map((f) => f.path), ["dist/logo.png", "docs/price list.pdf", "index.html", "js/app.js", "vendor/bootstrap/bootstrap.min.css", "vendor/jquery.min.js", "vendor/three/three.module.js"]);
  const jquery = map.files.find((f) => f.path === "vendor/jquery.min.js")!;
  assert.deepEqual([jquery.unread, jquery.language, jquery.lines, jquery.bytes, jquery.importedBy, jquery.symbols], [true, "javascript", 0, 3, 1, undefined]);
  assert.deepEqual(map.edges.map((e) => `${e.to} ${e.type}${e.estimated ? " estimated" : ""}`).sort(), [
    "dist/logo.png media", "docs/price list.pdf link", "js/app.js import", "vendor/bootstrap/bootstrap.min.css import", "vendor/jquery.min.js import", "vendor/three/three.module.js import",
  ]);
  // They're part of the city, but not of a tour through the code.
  assert.equal(planCity(map).buildings.length, 7);
  assert.ok(!highlightsTour(map).stops.some((s) => s.path.startsWith("vendor/")));
});

test("a folder that holds only a finished website is read like any other", async () => {
  const map = await mapPicked({ "README.md": "# Site", "dist/index.html": '<script src="app.js"></script>', "dist/app.js": "function start() {}\nstart();", "dist/extra.js": "var b = 2;" });
  assert.deepEqual(map.files.map((f) => f.path), ["dist/app.js", "dist/extra.js", "dist/index.html", "README.md"]);
  assert.equal(map.files[0].lines, 2);
  assert.equal(map.files[0].unread, undefined);
  // With its source next to it, the finished version stays out.
  const both = await mapPicked({ "src/app.js": "function start() {}", "dist/index.html": "<p>", "dist/app.js": "x()" });
  assert.deepEqual(both.files.map((f) => f.path), ["src/app.js"]);
  assert.equal(isOnlyABuild([{ path: "README.md" }], []), false);
});

test("the folder reader says what went wrong, not only that something did", async (t) => {
  const folder = (files: PickedFolder["files"]): PickedFolder => ({ name: "site", files, skipped: 0, tooMany: 0, leftOut: [] });
  const good = (path: string, text: string) => ({ path, file: new File([text], path) });
  const locked = (path: string) => ({ path, file: Object.assign(new File(["x"], path), { arrayBuffer: () => Promise.reject(new Error("locked")) }) });

  assert.deepEqual(await mapPickedFolder(folder([locked("a.js"), locked("b.js")]), nodeParser), {
    error: "None of the files in that folder could be read. Check that they still exist and that you may open them.",
  });
  // One locked file doesn't stop the rest.
  const some = await mapPickedFolder(folder([locked("a.js"), good("b.js", "export const b = 1;")]), nodeParser);
  assert.ok("map" in some);
  assert.deepEqual([some.map.files.map((f) => f.path), some.map.stats.skippedFiles], [["b.js"], 1]);
  // A surprise still gets the general message. Its details go to the browser's console.
  const logged = t.mock.method(console, "error", () => {});
  const broken: CodeParser = { prepare: () => {}, read: () => Promise.reject(new TypeError("x is undefined")), note: () => undefined };
  assert.deepEqual(await mapPickedFolder(folder([good("c.js", "1")]), broken), { error: "Something went wrong while reading that folder. Please try again." });
  assert.equal(logged.mock.callCount(), 1);
});

test("the terminal version carries on past a file it can't read", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "repopolis-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "a.js"), `import "./b.js";`);
  await writeFile(join(dir, "b.js"), "export const b = 1;");
  await writeFile(join(dir, "locked.js"), "x");
  // On Windows, a file another program holds open can be listed but not read.
  const busy = () => Promise.reject(Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" }));
  const folder = await readLocalFolder(dir, (path) => (path.endsWith("locked.js") ? busy() : readFile(path)));
  assert.deepEqual(folder.files.map((f) => f.path), ["a.js", "b.js"]);
  assert.deepEqual([folder.unread, folder.skipped], [["locked.js"], 1]);
  await assert.rejects(readLocalFolder(dir, busy), /^Error: None of the files in .+ could be read/);
});

test("the page hears how many files have been read, and the parser what is coming", async () => {
  const files = ["a.js", "b.py", "c.html"].map((path) => ({ path, file: new File(["x"], path) }));
  let coming: string[] = [];
  const slow: CodeParser = {
    prepare: (languages) => void (coming = [...languages]),
    read: async () => {
      await new Promise((done) => setTimeout(done, 70));
      return { imports: [], urls: [], parsedBy: "none" };
    },
    note: () => undefined,
  };
  const heard: string[] = [];
  await mapPickedFolder({ name: "site", files, skipped: 0, tooMany: 0, leftOut: [] }, slow, (read, of) => heard.push(`${read} of ${of}`));
  assert.deepEqual(heard, ["1 of 3", "2 of 3"]);
  assert.deepEqual(coming, ["javascript", "python", "html"]);
});

test("the page still hears back when the finished map can't be handed over", async (t) => {
  t.mock.method(console, "error", () => {});
  const folder: PickedFolder = { name: "site", files: [{ path: "a.js", file: new File(["export const a = 1;"], "a.js") }], skipped: 0, tooMany: 0, leftOut: [] };
  const sent: unknown[] = [];
  // What Chrome throws when copying a big map to the page runs out of memory.
  const post = (message: unknown) => {
    if (!sent.length && "map" in (message as object)) {
      sent.push("refused");
      throw new DOMException("Data cannot be cloned, out of memory.", "DataCloneError");
    }
    sent.push(message);
  };
  await answerFolder(folder, nodeParser, post);
  assert.deepEqual(sent, ["refused", { error: "That folder's map was too big to hand over to the page. Try a smaller folder, such as the one with the code." }]);
});

/** What gets read out of a list of files, as "file, file". */
const read = (paths: string, committed = false) => chooseFiles(paths.split(" ").map((path) => ({ path, size: 10 })), committed).files.map((f) => f.path).join(" ");

test("leaves out what tools made, and reads a project's own folders with the same name", () => {
  assert.equal(read("a.js node_modules/x/dist/b.js .venv/c.py venv/d.py"), "a.js");
  assert.equal(read("a.js vendor/x.js src/distance/b.js app/vendor/page.tsx"), "a.js src/distance/b.js app/vendor/page.tsx");
  assert.equal(read("main.go store/store.go Godeps/Godeps.json Godeps/_workspace/src/github.com/gorilla/mux/mux.go"), "main.go store/store.go");
  assert.equal(read("env/pyvenv.cfg env/lib/x.py src/env/y.py"), "src/env/y.py");
  assert.equal(read("env/bin/activate env/lib/x.py main.py"), "main.py");
  assert.equal(read("Cargo.toml target/x.rs src/target/y.rs"), "Cargo.toml src/target/y.rs");
  assert.equal(read("coverage/lcov.info coverage/a.js src/coverage/b.js"), "src/coverage/b.js");
  assert.equal(read("Shop.csproj obj/x.cs bin/y.cs tools/bin/z.cs"), "Shop.csproj tools/bin/z.cs");
  assert.equal(read("packages/a/package.json packages/a/dist/x.js packages/a/src/core/build/y.ts"), "packages/a/package.json packages/a/src/core/build/y.ts");
});

test("instructions that people install for a coding tool stay off the map, unless they're what the project is about", () => {
  const app = "README.md src/app.ts src/orders.ts src/kitchen.ts", skill = (folder: string) => `${folder}/skills/design/SKILL.md ${folder}/skills/design/scripts/search.py`;
  for (const committed of [true, false]) {
    assert.equal(read(`${app} ${[".agents", ".claude", ".cursor", ".devin", ".a-new-tool", ".github", "web/.claude"].map(skill).join(" ")}`, committed), app);
    // What a team writes for a tool itself, and folders that only have the same name.
    for (const own of [".claude/settings.json", ".cursor/rules/style.mdc", "skills/fire.ts", "src/skills/jump.ts"]) assert.equal(read(`${app} ${own}`, committed), `${app} ${own}`);
    // A collection of such instructions, with a script to check them.
    const collection = `README.md check.py ${skill(".claude")}`;
    assert.equal(read(collection, committed), collection);
  }
  // A page that uses one of these files doesn't use a file that's gone.
  assert.ok(mayBeLeftOut(".claude/skills/design/theme.css"));
  assert.ok(!mayBeLeftOut("src/skills/jump.ts"));
});

test("opening your own folder shows the project once, without the copies that a coding tool works in", async () => {
  const project = { "package.json": "{}", "src/app.ts": "export const a = 1;\n", "src/worktrees/list.ts": "export const b = 1;\n" };
  const copies = Object.fromEntries([".agents/worktrees/one", ".agents/worktrees/two", ".worktrees/three"].flatMap((folder) => Object.entries(project).map(([path, text]) => [`${folder}/${path}`, text])));
  const pictures = { "test-results/.last-run.json": "{}", "test-results/home/shot.png": "png", "playwright-report/index.html": "<p>", "playwright-report/data/a.png": "png", "app/test-results/page.tsx": "export default function Page() {}\n" };
  const everything = { ...project, ".agents/settings.json": "{}", ...copies, ...pictures };
  const own = [".agents/settings.json", "app/test-results/page.tsx", "package.json", "src/app.ts", "src/worktrees/list.ts"];
  assert.deepEqual((await mapPicked(everything)).files.map((f) => f.path).sort(), own);
  // The same through the terminal, which goes into the folders by itself.
  const folder = (names: string[]): Folder<{ size: number }> => ({
    list: async () => [...new Set(names.map((name) => name.split("/")[0]))].map((name) => (names.includes(name) ? { name, open: async () => ({ size: 1 }) } : { name, folder: folder(names.filter((n) => n.startsWith(`${name}/`)).map((n) => n.slice(name.length + 1))) })),
  });
  assert.deepEqual((await walk(folder(Object.keys(everything)))).found.map((f) => f.path).sort(), own);
});

test("in a repo, a build folder at the top mostly holds the scripts that do the building", () => {
  assert.equal(read("package.json build/webpack.js"), "package.json");
  assert.equal(read("package.json build/webpack.js", true), "package.json build/webpack.js");
  assert.equal(read("a.js build/index.html build/app.js", true), "a.js");
});

test("a huge project keeps what says the most", () => {
  const files = [
    ...Array.from({ length: LIMITS.maxFiles }, (_, i) => ({ path: `__fixtures__/f${i}.js`, size: 900 })),
    ...Array.from({ length: 3 }, (_, i) => ({ path: `src/core/c${i}.js`, size: 10 + i })),
    { path: "zoo/last.js", size: 5 },
  ];
  const { files: kept, tooMany, skipped } = chooseFiles(files, true);
  assert.equal(kept.length, LIMITS.maxFiles);
  assert.deepEqual([tooMany, skipped], [4, 4]);
  assert.equal(kept.filter((f) => !f.path.startsWith("__fixtures__")).length, 4);
  // A lot of text counts as well, not only a lot of files.
  const heavy = chooseFiles(Array.from({ length: 300 }, (_, i) => ({ path: `data/f${i}.txt`, size: 900_000 })), true).files;
  assert.ok(heavy.reduce((sum, f) => sum + f.size, 0) <= LIMITS.maxTextBytes && heavy.length > 100);
});

test("a picked folder with more files than we open keeps what says the most, like a repo", async () => {
  // The first files in the listing used to be opened, and the rest left out: here, only the sample files.
  const file = (name: string) => ({ kind: "file", name, getFile: async () => new File(["x"], name) });
  const folder = (name: string, entries: unknown[]) => ({ kind: "directory", name, async *values() { yield* entries; } });
  // More than twice as many as we open, so the files waiting are cut down while the folder is still being listed.
  const samples = Array.from({ length: 2 * LIMITS.maxFound + 500 }, (_, i) => file(`f${i}.js`));
  const root = folder("big", [
    folder("lib", [file("a0.js"), file("a1.js"), file("a2.js")]),
    folder("__fixtures__", samples),
    folder("src", [folder("core", [file("c0.js"), file("c1.js"), file("c2.js")])]),
    folder("zoo", [file("last.js")]),
  ]);
  const picked = await readHandle(root as unknown as FileSystemDirectoryHandle);
  const own = picked.files.map((f) => f.path).filter((path) => !path.startsWith("__fixtures__/"));
  assert.deepEqual(own.sort(), ["lib/a0.js", "lib/a1.js", "lib/a2.js", "src/core/c0.js", "src/core/c1.js", "src/core/c2.js", "zoo/last.js"]);
  assert.equal(picked.files.length, LIMITS.maxFiles);
  // The sample files that weren't opened, and the opened ones that didn't fit on the map.
  const left = samples.length + 7 - LIMITS.maxFiles;
  assert.deepEqual([picked.tooMany, picked.skipped], [left, left]);
});

test("in a picked folder with too many files, images don't crowd out the code", async () => {
  const file = (name: string) => ({ kind: "file", name, getFile: async () => new File(["x"], name) });
  const folder = (name: string, entries: unknown[]) => ({ kind: "directory", name, async *values() { yield* entries; } });
  const many = (count: number, each: number, ext: string) =>
    Array.from({ length: count }, (_, d) => folder(`d${d}`, Array.from({ length: each }, (_, i) => file(`f${i}.${ext}`))));
  // 25,000 pictures in 1,250 folders, listed before 6,000 code files in 200 folders.
  const root = folder("app", [folder("assets", many(1250, 20, "png")), folder("src", many(200, 30, "ts"))]);
  const picked = await readHandle(root as unknown as FileSystemDirectoryHandle);
  const media = picked.files.filter((f) => f.path.endsWith(".png")).length;
  // As on a repo's map: the most code files there's room for, and pictures up to their own limit.
  assert.deepEqual([picked.files.length - media, media], [LIMITS.maxFiles, LIMITS.maxMediaFiles]);
});

test("a picked file that can't be opened gives its place to the next one", async () => {
  const opened: Folder<{ size: number }> = {
    list: async () => [
      { name: "locked.ts", open: () => Promise.reject(new Error("locked")) },
      ...Array.from({ length: LIMITS.maxFound }, (_, i) => ({ name: `f${i}.ts`, open: async () => ({ size: 1 }) })),
    ],
  };
  const { found, unopened, tooMany } = await walk(opened);
  assert.deepEqual([found.length, unopened, tooMany], [LIMITS.maxFound, 1, 0]);
});

test("a path through hundreds of folders is left out", () => {
  assert.equal(read(`a.js ${"x/".repeat(500)}b.js`), "a.js");
});

test("a file can have any name", async () => {
  const map = await mapPicked({ "Foo.constructor": "a", "bar.__proto__": "b", "constructor": "c", "toString.js": "import './a.js'", "a.js": "" });
  assert.ok(map.files.every((f) => typeof f.language === "string"));
  structuredClone(map); // what the browser does to hand it over
});

test("one file or folder that can't be opened doesn't stop the rest", async () => {
  const broken = () => Promise.reject(new Error("locked"));
  const file = (name: string, text: string) => ({ kind: "file", name, getFile: async () => new File([text], name) });
  const folder = (name: string, entries: unknown[]) => ({ kind: "directory", name, async *values() { yield* entries; } });
  const picked = await readHandle(folder("site", [
    file("a.js", "1"), { kind: "file", name: "locked.js", getFile: broken }, { kind: "directory", name: "private", values: () => { throw new Error("no"); } }, folder("src", [file("b.js", "2")]),
  ]) as unknown as FileSystemDirectoryHandle);
  assert.deepEqual(picked.files.map((f) => f.path), ["a.js", "src/b.js"]);
  assert.equal(picked.skipped, 1);
  await assert.rejects(() => readHandle({ name: "gone", values: () => { throw new Error("no"); } } as unknown as FileSystemDirectoryHandle), /couldn't open that folder/);
});

test("minified files, source maps and binaries are left out, and files that only look like them are read", () => {
  for (const path of ["vendor/jquery.min.js", "vendor/JQUERY.MIN.JS", "css/site.min.css", "dist/app.js.map", "dist/app.css.map", "lib/parser.wasm", "app.pyc", "data.sqlite"]) {
    assert.ok(skipsFile(path, 10), `${path} should be left out`);
  }
  for (const path of ["src/min.js", "src/admin.js", "src/map.ts", "src/maps/index.js", "src/sitemap.xml"]) {
    assert.ok(!skipsFile(path, 10), `${path} should be read`);
  }
});

test("what Unity and Godot write next to every file of a game is left out", async () => {
  for (const path of ["Assets/Player.cs.meta", "Assets/Sprites.meta", "coin.png.import", "player.gd.uid", "icon.png.flags"]) assert.ok(skipsFile(path, 10), `${path} should be left out`);
  for (const path of ["src/meta.ts", "meta/README.md", "scripts/db.import", "src/uid.ts", "Assets/Player.cs"]) assert.ok(!skipsFile(path, 10), `${path} should be read`);

  const game = { "Game/Assets/Player.cs": "class Player {}", "Game/ProjectSettings/ProjectVersion.txt": "m_EditorVersion: 2022.3", "Game/Library/Shop/Copy.cs": "class Copy {}", "Game/Temp/a.txt": "a", "Game/Logs/b.txt": "b" };
  assert.deepEqual((await mapPicked(game)).files.map((f) => f.path).sort(), ["Game/Assets/Player.cs", "Game/ProjectSettings/ProjectVersion.txt"]);
  // Without a game next to it, a folder with the same name is the project's own.
  assert.deepEqual((await mapPicked({ "src/Library/Book.cs": "class Book {}", "src/Logs/a.ts": "export const a = 1;" })).files.map((f) => f.path).sort(), ["src/Library/Book.cs", "src/Logs/a.ts"]);
});

test("every ending in the list of binary files can match", () => {
  for (const ending of BINARY_EXTENSIONS) {
    // Only the part after the last dot is looked up, so "min.js" could never match.
    assert.ok(!ending.includes("."), `${ending} has a dot`);
    assert.ok(skipsFile(`lib/data.${ending}`, 10) && skipsFile(`lib/DATA.${ending.toUpperCase()}`, 10), `a .${ending} file is read`);
  }
  // These endings have a rule of their own, which runs first.
  for (const ending of ["min.js", "min.css", "map"]) assert.ok(!BINARY_EXTENSIONS.includes(ending), `${ending} is listed twice`);
});

test("a folder with tests, examples or documents is known by one word in a longer name", () => {
  const tests = ["runtime-tests/deno/a.ts", "test-d/a.ts", "src/MyApp.UnitTests/A.cs", "MyApp.Tests/A.cs", "IntegrationTests/A.cs", "AppUITests/A.swift", "http/src/jvmTest/kotlin/A.kt", "src/test/java/org/shop/A.java", "app/src/testDemo/kotlin/A.kt", "app/src/androidTestDebug/kotlin/A.kt", "src/TestApp/Program.cs", "dts-test/a.ts", "src/__tests__/a.ts", "a/b.test.ts", "test/a.js",
    "polls/tests.py", "tests.py", "src/tests.rs", "src/db/test.rs", "test.js", "packages/clamp/test.mjs"];
  for (const path of tests) assert.ok(isTest(path) && isSupporting(path), `${path} is a test`);
  for (const path of ["packages/bench/a.ts", "benchsuite/a.py", "src/__benchmarks__/a.ts", "docs-v3/a.md", "docs_CN/a.md", "api-docs/a.html", "react-examples/a.js", "Example-iOS/A.swift", "Shop-Demo/A.swift", "Demo/A.swift", "playgrounds/run.js"]) {
    assert.ok(isSupporting(path) && !isTest(path), `${path} is beside the code, and no test`);
  }
  const own = ["src/latest/a.ts", "contest/a.ts", "mockwebserver/A.kt", "src/Testimonials/A.tsx", "packages/test-runner/a.ts", "apps/api/src/demo/a.ts", "src/testing.py", "src/doctor/a.ts", ".env.example", "src/workbench/a.ts", "app/src/main/kotlin/com/google/samples/apps/A.kt", "src/main/java/org/test/docs/A.java",
    "test.py", "app/routers/tests.py", "shop/settings/tests.py", "src/pages/tests.tsx", "src/latests.py"];
  for (const path of own) assert.ok(!isSupporting(path), `${path} is the project's own`);
});
