import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { parseGitHubUrl, possibleRefs } from "../lib/github.ts";
import { readTarGz } from "../lib/tar.ts";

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
  ];
  for (const [link, ref] of links) assert.deepEqual(parseGitHubUrl(link), ky(ref), link);
});

test("keeps dots in repo names", () => {
  assert.equal(parseGitHubUrl("https://github.com/vercel/next.js").name, "next.js");
});

test("refuses anything that isn't a GitHub repo", () => {
  for (const link of ["https://example.com/a/b", "https://github.com.evil.com/a/b", "github.com/sindresorhus", "hello", "a/..", "https://github.com/a/b/tree/../../c", "https://github.com/a/b/tree/%E0%A4%A"]) {
    assert.throws(() => parseGitHubUrl(link), /GitHub repo link/, link);
  }
});

test("a folder link tries the branch before the longer name", () => {
  assert.deepEqual(possibleRefs("main/source/core"), ["main", "main/source", "main/source/core"]);
  assert.deepEqual(possibleRefs(""), [""]);
});

test("stops an archive that unpacks into far more than it should", () => {
  const bomb = gzipSync(Buffer.alloc(5_000_000));
  assert.throws(() => readTarGz(bomb, { maxBytes: 1_000_000 }), /too big/);
});
