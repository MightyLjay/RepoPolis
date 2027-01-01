// An answer says "Each one comes before the files it uses." Then that has to be true.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, inOrderOfUse } from "../lib/local-answer.ts";
import type { RepoFile, RepoMap } from "../lib/types.ts";
import { mapOf } from "./helpers.ts";

const answer = async (files: Parameters<typeof mapOf>[0], question: string) => {
  const { stops, text } = answerBySearch(await mapOf(files), question);
  return { paths: stops.map((s) => s.path), text };
};

test("a file that two stops use comes after both", async () => {
  const { paths, text } = await answer({
    "src/login/Login.jsx": 'import useLogin from "../hooks/useLogin";\nexport default function Login() { return <form onSubmit={useLogin()} />; }\n',
    "src/signup/LoginAgain.jsx": 'import useLoginAgain from "../hooks/useLoginAgain";\nexport default function LoginAgain() { return <form onSubmit={useLoginAgain()} />; }\n',
    "src/hooks/useLogin.js": 'import { keep } from "../context/LoginContext";\nexport default function useLogin() { return () => keep(1); }\n',
    "src/hooks/useLoginAgain.js": 'import { keep } from "../context/LoginContext";\nexport default function useLoginAgain() { return () => keep(2); }\n',
    "src/context/LoginContext.jsx": "export const keep = (user) => user;\n",
  }, "How does login work?");
  const at = (name: string) => paths.findIndex((path) => path.endsWith(`/${name}`));
  assert.equal(paths.length, 5, paths.join());
  assert.equal(at("LoginContext.jsx"), 4, paths.join());
  // And each path stays together: a screen, and then what it uses.
  assert.equal(at("useLogin.js"), at("Login.jsx") + 1, paths.join());
  assert.equal(at("useLoginAgain.js"), at("LoginAgain.jsx") + 1, paths.join());
  assert.match(text, /Each one comes before the files it uses\.$/);
});

test("when files use each other, the best match goes first, and the answer says so", async () => {
  const { paths, text } = await answer({
    "app/login.py": "from app.recovery import recover\n\ndef login():\n    return recover\n",
    "app/recovery.py": "def recover():\n    from app.login import login\n    return login\n\ndef recover_login():\n    pass\n",
    "app/cart.py": "def add():\n    pass\n",
  }, "How does login work?");
  assert.deepEqual(paths, ["app/login.py", "app/recovery.py"]);
  assert.match(text, /Each one comes before the files it uses, unless they use each other\.$/);
});

test("an answer says nothing about what uses what when no stop uses another", async () => {
  const { paths, text } = await answer({ "src/login.js": "exports.login = () => 1;\n", "src/login-page.js": "exports.show = () => 2;\n", "src/cart.js": "exports.add = () => 3;\n" }, "How does login work?");
  assert.deepEqual(paths, ["src/login.js", "src/login-page.js"]);
  assert.match(text, /The best match comes first\.$/);
});

test("the order is right for any files and roads", () => {
  let seed = 7;
  const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below; // always the same numbers
  for (let round = 0; round < 400; round++) {
    const files = Array.from({ length: 2 + random(8) }, (_, i) => ({ path: `${i}.js` }) as RepoFile), any = () => files[random(files.length)].path;
    const edges = Array.from({ length: random(14) }, () => ({ from: any(), to: any(), type: "import" }));
    const order = inOrderOfUse({ files, edges } as unknown as RepoMap, files).map((f) => f.path), place = new Map(order.map((path, i) => [path, i]));
    assert.deepEqual([...order].sort(), files.map((f) => f.path).sort(), "every file once");
    const leads = (from: string, to: string, seen = new Set<string>()): boolean => from === to || edges.some((e) => e.from === from && !seen.has(e.to) && seen.add(e.to) && leads(e.to, to, seen));
    const wrong = edges.filter(({ from, to }) => place.get(from)! > place.get(to)! && !leads(to, from));
    assert.deepEqual(wrong, [], `round ${round}: ${order.join(" ")}`);
    if (!edges.some((e) => e.from !== e.to)) assert.deepEqual(order, files.map((f) => f.path), "without roads the order stays as it was");
  }
});
