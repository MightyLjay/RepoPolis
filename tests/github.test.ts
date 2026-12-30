import assert from "node:assert/strict";
import { test } from "node:test";
import { findTip } from "../lib/branches.ts";
import { parseGitHubUrl, possibleRefs } from "../lib/github.ts";
import { readTarGz } from "../lib/tar.ts";
import { archive } from "./archive.ts";
import { quickest } from "./helpers.ts";

const ky = (ref = "") => ({ owner: "sindresorhus", name: "ky", ref });

test("accepts the links people actually copy", () => {
  const links: [string, string][] = [
    ["sindresorhus/ky", ""],
    ["  https://github.com/sindresorhus/ky/  ", ""],
    ["github.com/sindresorhus/ky.git", ""],
    ["https://github.com/sindresorhus/ky.git/", ""],
    ["https://github.com/sindresorhus/ky?tab=readme-ov-file", ""],
    ["https://github.com/sindresorhus/ky#readme", ""],
    ["https://github.com/sindresorhus/ky/issues/12", ""],
    ["https://github.com/sindresorhus/ky/tree/main", "main"],
    ["https://github.com/sindresorhus/ky/tree/main/source", "main/source"],
    ["https://github.com/sindresorhus/ky/blob/main/readme.md", "main/readme.md"],
    ["https://github.com/sindresorhus/ky/blame/main/readme.md", "main/readme.md"],
    ["https://github.com/sindresorhus/ky/commits/main/", "main"],
  ];
  for (const [link, ref] of links) assert.deepEqual(parseGitHubUrl(link), ky(ref), link);
});

test("keeps dots in repo names", () => {
  assert.equal(parseGitHubUrl("https://github.com/vercel/next.js").name, "next.js");
});

test("refuses anything that isn't a GitHub repo", () => {
  for (const link of ["https://example.com/a/b", "https://github.com.evil.com/a/b", "github.com/sindresorhus", "hello", "a/..", "https://github.com/a/b/tree/../../c", "https://github.com/a/b/tree/%E0%A4%A"]) {
    assert.throws(() => parseGitHubUrl(link), /Use a link like/, link);
  }
});

test("a folder link tries the branch before the longer name", () => {
  assert.deepEqual(possibleRefs("main/source/core"), ["main", "main/source", "main/source/core"]);
  assert.deepEqual(possibleRefs(""), [""]);
});

test("refuses a link that is far too long, without thinking about it", () => {
  const ms = quickest(100, () => () => {
    for (const link of [`a${"/".repeat(200_000)}b`, `https://github.com/a/b/tree/${"x/".repeat(5000)}`]) assert.throws(() => parseGitHubUrl(link), /Use a link like/);
  });
  assert.ok(ms < 100, `${ms} ms`);
  assert.ok(possibleRefs("x/".repeat(240)).length <= 12);
});

test("understands GitHub's newer links to a branch", () => {
  assert.equal(parseGitHubUrl("https://github.com/sindresorhus/ky/tree/refs/heads/main").ref, "main");
});

test("reads an archive in small pieces, and only the files we ask for", async () => {
  const long = `src/${"deep/".repeat(25)}file.ts`;
  const big = "x".repeat(2_500_000); // bigger than one piece
  const seen: [string, number, string][] = [];
  const { commit } = await readTarGz(archive({ "a.ts": "first", "big.txt": big, "skipped.txt": "no", [long]: "last" }), {
    want: (path, size) => (path === "skipped.txt" ? 0 : path === "big.txt" ? 3 : size),
    found: (path, size, data) => seen.push([path, size, data.toString()]),
  });
  assert.equal(commit, "a".repeat(40));
  assert.deepEqual(seen, [["a.ts", 5, "first"], ["big.txt", big.length, "xxx"], ["skipped.txt", 2, ""], [long, 4, "last"]]);
  let whole = 0;
  await readTarGz(archive({ "big.txt": big }), { want: (_path, size) => size, found: (_path, _size, data) => (whole = data.length) });
  assert.equal(whole, big.length);
});

test("stops an archive that unpacks into far more than it should", async () => {
  const nothing = { want: () => 0, found: () => {} };
  const bomb = archive({ "a.txt": Buffer.alloc(5_000_000) });
  // The status is what the server answers: too big is the repo's fault, a damaged download GitHub's.
  await assert.rejects(() => readTarGz(bomb, nothing, 1_000_000), { message: /too big/, status: 422 });
  await assert.rejects(() => readTarGz(Buffer.from("not an archive"), nothing), { message: /damaged/, status: 502 });
});

/** Pretends to be GitHub, with one branch, one tag with a message, and a main branch. */
const commitOf = { main: "1".repeat(40), fix: "2".repeat(40), tag: "3".repeat(40), tagNote: "4".repeat(40) };
const gitHub = (status = 200) => (async (_url: string, init: RequestInit) => {
  const asked = new TextDecoder().decode(init.body as Uint8Array);
  const lines = [`${commitOf.main} HEAD symref-target:refs/heads/main`, `${commitOf.main} refs/heads/main`, `${commitOf.fix} refs/heads/fix/#1`, `${commitOf.fix} refs/heads/mainly`, `${commitOf.tagNote} refs/tags/v1 peeled:${commitOf.tag}`];
  return new Response(lines.filter((l) => asked.includes(`ref-prefix ${l.split(" ")[1].replace("mainly", "main")}\n`)).map((l) => `0050${l}\n`).join("") + "0000", { status });
}) as typeof fetch;

test("finds the newest commit of a branch or tag", async () => {
  assert.deepEqual(await findTip(ky(), gitHub()), { commit: commitOf.main, ref: "main", official: true });
  assert.deepEqual(await findTip(ky("main/source/core"), gitHub()), { commit: commitOf.main, ref: "main", official: true });
  assert.deepEqual(await findTip(ky("fix/#1"), gitHub()), { commit: commitOf.fix, ref: "fix/#1", official: true });
  assert.deepEqual(await findTip(ky("v1"), gitHub()), { commit: commitOf.tag, ref: "v1", official: true });
});

test("says what's wrong when a branch or repo doesn't exist", async () => {
  await assert.rejects(() => findTip(ky("nope"), gitHub()), /sindresorhus\/ky has no branch or tag called "nope"/);
  await assert.rejects(() => findTip(ky("Main"), gitHub()), /no branch or tag called "Main"/);
  await assert.rejects(() => findTip(ky(), gitHub(401)), /Couldn't find sindresorhus\/ky/);
  // When GitHub doesn't answer the question, the download has to find out.
  assert.equal(await findTip(ky(), gitHub(500)), undefined);
});

test("a commit only counts as the project's own when it's on a branch we asked about", async () => {
  assert.equal((await findTip(ky(commitOf.main), gitHub()))?.official, true);
  assert.equal((await findTip(ky("9".repeat(40)), gitHub()))?.official, false);
  assert.deepEqual(await findTip(ky("abc1234"), gitHub()), { ref: "abc1234", official: false });
});
