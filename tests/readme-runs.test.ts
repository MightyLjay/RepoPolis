// A readme nearly always says how to start the project. People write that in many ways.
import assert from "node:assert/strict";
import { test } from "node:test";
import { highlightsTour } from "../lib/local-answer.ts";
import { runInReadme } from "../lib/readme.ts";
import { mapOf, quickest } from "./helpers.ts";

const file = (path: string) => ({ path, language: "python", lines: 9, bytes: 99, district: "", parsedBy: "tree-sitter" as const, imports: [], external: [], importedBy: 0 });
const FILES = ["src/bot.py", "src/db.py", "shop/main.py", "shop/__main__.py", "desk.py"].map(file);
const runs = (...lines: string[]) => runInReadme(lines.join("\n"), "", FILES);

test("the file to run is found with the Python of a project's own folder, on every kind of computer", () => {
  for (const python of [".venv/bin/python", "./venv/bin/python3", "/home/kim/shop/.venv/bin/python3.12", "venv\\Scripts\\python.exe", ".\\.venv\\Scripts\\python", "ExecStart=/opt/bot/venv/bin/python", "$ python", "!python"]) {
    assert.equal(runs("```bash", `${python} src/bot.py`, "```"), "src/bot.py", python);
    assert.equal(runs(`${python} -m shop.main`), "shop/main.py", python);
  }
  assert.equal(runs("venv\\Scripts\\python.exe src\\bot.py"), "src/bot.py");
});

test("the file to run is found with the tools that start one", () => {
  for (const command of ["uv run desk.py", "chainlit run desk.py", "fastapi dev desk.py", "python -m streamlit run desk.py", "py -m flet run desk.py", "flet run desk.py"]) assert.equal(runs(command), "desk.py", command);
  for (const command of ["python -m uvicorn shop.main:app --reload", ".venv/bin/python -m uvicorn shop.main:app", "uv run uvicorn shop.main:app"]) assert.equal(runs(command), "shop/main.py", command);
  assert.equal(runs("uv run python -m shop"), "shop/__main__.py");
});

test("what gets Python ready, or only looks like a command, runs no file", () => {
  assert.equal(runs("python3 -m venv .venv", ".venv/bin/python -m pip install -r requirements.txt", ".venv/bin/python -m unittest discover -s tests", "The folder ipython desk.py", "See mypython src/bot.py"), undefined);
});

test("a bot starts at the file that its readme says to run, and not at the one that makes a backup", async () => {
  const map = await mapOf({
    "README.md": "# Timetable\n\n```bash\npython3 -m venv .venv\n.venv/bin/python src/bot.py\n```\n\nFor a backup: `docker compose exec timetable python src/db.py backup`.\n",
    "src/bot.py": "import db\nimport words\n\ndef start():\n    db.load()\n\nstart()\n",
    "src/db.py": "import words\n\ndef load():\n    pass\n\ndef backup():\n    pass\n\ndef save():\n    pass\n",
    "src/words.py": "def hello():\n    pass\n",
  });
  const door = highlightsTour(map).stops.find((s) => s.title === "The front door")!;
  assert.equal(door.path, "src/bot.py");
  assert.match(door.caption, /^The readme says to run this file\./);
});

test("of many separate programs, the tour begins at the one that the readme says to run", async () => {
  const program = 'def go():\n    pass\n\nif __name__ == "__main__":\n    go()\n', files: Record<string, string> = {};
  for (let n = 0; n < 12; n++) files[`models/${"abcdefghijkl"[n]}_model.py`] = program;
  const door = async (readme: string) => highlightsTour(await mapOf({ ...files, "README.md": readme })).stops.find((s) => s.title === "The front door")!;
  const told = await door("# Models\n\n```\npython models/g_model.py --quick\n```\n");
  assert.equal(told.path, "models/g_model.py");
  assert.equal(told.caption, "The project holds 12 separate programs. This is the one that the readme says to run.");
  assert.match((await door("# Models\n\nTwelve of them.\n")).caption, /^The project holds 12 separate programs\. This one is a place to begin\./);
});

test("finding it stays fast, whatever the readme holds", () => {
  for (const piece of ["/bin/python ", "\\Scripts\\", ".venv/bin/python -m uvicorn ", "python -m streamlit run ", "uv run ", "uv run -a ", "=python.exe ", "fastapi dev ../"])
    for (const text of [piece.repeat(40_000 / piece.length), `${piece.repeat(290 / piece.length)}\n`.repeat(130)]) {
      const time = quickest(100, () => () => runInReadme(text, "", [file("a.py")]));
      assert.ok(time < 100, `${piece} ${time} ms`);
    }
});
