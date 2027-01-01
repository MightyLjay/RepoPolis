// A project can hold the same file in more than one folder, such as one app for each toolkit. A tour shows it once.
import assert from "node:assert/strict";
import { test } from "node:test";
import { whereElse } from "../lib/copies.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { relevantFiles } from "../lib/relevant.ts";
import { mapOf, quickest } from "./helpers.ts";

/** One app with a login form, a part that shows errors, and a button that every page uses. */
const app = (folder: string, link: string) => Object.fromEntries(Object.entries({
  "index.tsx": 'import { Login } from "./pages/login";\nimport { Shop } from "./pages/shop";\nexport const start = () => [Login, Shop];\n',
  "pages/login.tsx": 'import { Button } from "../ui/button";\nimport { LoginForm } from "../forms/login-form";\nexport function Login() {\n  return <><LoginForm /><Button /></>;\n}\n',
  "pages/shop.tsx": 'import { Button } from "../ui/button";\nimport { FormError } from "../forms/error";\nexport function Shop() {\n  return <><Button /><FormError /></>;\n}\n',
  "forms/login-form.tsx": `import { useState } from "react";\nimport { Button } from "../ui/button";\nimport { FormError } from "./error";\nimport { send } from "../lib/send";\nimport { Link } from "${link}";\nexport interface LoginFormProps { onDone: () => void }\nexport function LoginForm({ onDone }: LoginFormProps) {\n  const [name, setName] = useState("");\n  return <form onSubmit={() => send(name).then(onDone)}><input onChange={(e) => setName(e.target.value)} /><FormError /><Button /><Link /></form>;\n}\n`,
  "forms/error.tsx": "export function FormError({ message }: { message?: string }) {\n  return message ? <p role=\"alert\">{message}</p> : null;\n}\n",
  "ui/button.tsx": "export function Button() {\n  return <button />;\n}\n",
  "lib/send.ts": "export async function send(name: string) {\n  return name;\n}\n",
}).map(([path, text]) => [`apps/${folder}/src/${path}`, text]));
const shop = { "README.md": "# Shop\n\nThe same shop, made three times.\n", ...app("next", "next/link"), ...app("pages", "next/link"), ...app("vite", "react-router") };

test("an answer shows a file once, also when it's in three apps", async () => {
  const map = await mapOf(shop);
  const errors = answerBySearch(map, "How are errors handled?");
  assert.deepEqual(errors.stops.map((s) => s.path), ["apps/next/src/forms/error.tsx"]);
  assert.match(errors.stops[0].caption, / 2 other folders have the same file\.$/);
  assert.equal(errors.text, "One file matches your question by name.");

  // The forms take their links from two toolkits, and are the same in everything else. And one answer stays in one app.
  const login = answerBySearch(map, "How does logging in work?").stops;
  assert.deepEqual(login.map((s) => s.path).sort(), ["apps/next/src/forms/login-form.tsx", "apps/next/src/pages/login.tsx"]);
  assert.match(login.find((s) => s.path.endsWith("login-form.tsx"))!.caption, / 2 other folders have nearly the same file\.$/);
});

test("a first tour doesn't stop at the same file again", async () => {
  const { stops } = highlightsTour(await mapOf(shop)), names = stops.map((s) => s.path.split("/src/").pop());
  assert.equal(new Set(names).size, names.length, names.join());
  // It stays in the app with the front door.
  const door = stops.find((s) => s.title === "The front door")!.path.split("/src/")[0];
  assert.equal(stops.find((s) => s.title === "The power station")!.path, `${door}/src/ui/button.tsx`);
});

test("someone who asks for a file by its name sees every one of them", async () => {
  const { stops } = answerBySearch(await mapOf(shop), "Where is error.tsx?");
  assert.deepEqual(stops.slice(0, 3).map((s) => s.path).sort(), ["next", "pages", "vite"].map((name) => `apps/${name}/src/forms/error.tsx`));
});

test("two files aren't the same because of their name and their length", async () => {
  const map = await mapOf({
    // One says what a tag does in the browser, and the other what it does on the server.
    "phases/client/visitors/tag.js": 'import { effect } from "../effects.js";\nimport { html } from "../dom.js";\nexport function Tag(node) {\n  return effect(html(node));\n}\n',
    "phases/server/visitors/tag.js": 'import { print } from "../printer.js";\nimport { safe } from "../safe.js";\nexport function Tag(node) {\n  return print(safe(node), 1);\n}\n',
    // Two pages with the same text, at two addresses.
    "app/page.jsx": "export default function Page() {\n  return null;\n}\n",
    "app/chat/page.jsx": "export default function Page() {\n  return null;\n}\n",
    "one/web/index.html": '<link rel="stylesheet" href="style.css">\n<h1>Lamp</h1>\n',
    "two/web/index.html": '<link rel="stylesheet" href="style.css">\n<h1>Door bell</h1>\n',
  });
  for (const file of map.files) assert.equal(whereElse(map, file), undefined, file.path);
  assert.equal(relevantFiles(map, "How does a tag work?").length, 2);
});

test("a few lines more or less don't make it another file", async () => {
  const form = (more: string) => `import { send } from "./send";\nexport function Form() {\n${"  send(\"name\");\n".repeat(60)}${more}}\nexport const title = "Log in";\n`;
  const map = await mapOf({ "one/auth/form.ts": form(""), "two/auth/form.ts": form("  //\n".repeat(3)), "three/auth/form.ts": form('  send("town");\n'.repeat(12)) });
  const said = (path: string) => whereElse(map, map.files.find((f) => f.path === path)!);
  assert.equal(said("one/auth/form.ts"), "Another folder has nearly the same file.");
  assert.equal(said("three/auth/form.ts"), undefined);
});

test("finding the same files stays fast in a project with thousands of them", async () => {
  const text = (i: number) => `export function login${i % 7}() {\n  return ${i};\n}\n`;
  const map = await mapOf(Object.fromEntries(Array.from({ length: 4000 }, (_, i) => [`lesson-${i}/src/login.js`, text(i)])));
  const took = quickest(400, () => { const fresh = { ...map }; return () => map.files.slice(0, 50).forEach((file) => whereElse(fresh, file)); });
  assert.ok(took < 400, `${took} ms`);
});
