// Small helpers for writing numbers and names in sentences.

/** "1 file", "2 files", "1,200 files" */
export const count = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** "840 bytes", "12 KB", "3.4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return count(bytes, "byte");
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** "cart.ts", with as many of its folders as it takes to tell it from the project's other files with that name: "shop/cart.ts". */
export function namesOfFiles(paths: string[], files: { path: string }[]): Map<string, string> {
  const namesakes = new Map(paths.map((path) => [nameOfFile(path), [] as string[]]));
  for (const { path } of files) namesakes.get(nameOfFile(path))?.push(path);
  return new Map(paths.map((path) => {
    const folders = path.split("/");
    let name = folders.pop()!;
    let twins = namesakes.get(name)!.filter((other) => other !== path);
    while (twins.length && folders.length) {
      name = `${folders.pop()}/${name}`;
      twins = twins.filter((other) => `/${other}`.endsWith(`/${name}`));
    }
    return [path, name];
  }));
}

/** What a visitor should know about a project that's too big for one map. */
export const partOnly = ({ notMapped }: { notMapped?: number }) =>
  `This project is very big, so ${notMapped ? count(notMapped, "file") : "a part of it"} ${notMapped && notMapped > 1 ? "aren't" : "isn't"} on the map. Sample files and tests were left out first.`;

const MOST_NAMES = 4;
/** What a visitor should know about a project that keeps a part of itself out of its downloads (see kept-out.ts). */
export function notInDownload(names: string[]): string {
  if (names.includes("*")) return "The project puts only a part of its files in its downloads, so the rest can't be on this map.";
  const shown = names.slice(0, names.length > MOST_NAMES + 1 ? MOST_NAMES : names.length), more = names.length - shown.length;
  const all = more ? [...shown, `${more} more`] : shown;
  return `The project keeps ${all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]} out of its downloads, so ${names.length > 1 ? "they" : "it"} can't be on this map.`;
}

export const nameOfFile = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const isReadme = ({ path }: { path: string }) => /^readme/i.test(nameOfFile(path));
/** True in a folder with the name of the project itself, such as "packages/zod" in Zod. */
export const isInFolder = (name: string, path: string) => path.toLowerCase().split("/").slice(0, -1).includes(name.toLowerCase());

const THINGS = "admin|user|student|teacher|staff|customer|employee|doctor|patient|member|supplier|product|item|order|category|book|room|course|post|blog|task|job|event|recipe|expense";
// "homepage", "checklist" and "bookmarks" are words of their own, so only pairs that say something together are here.
const JOINED = new RegExp(`(?<![a-z])(?:(add|edit|delete|remove|update|view|manage|create|insert|search|change|reset|forgot|verify|check|save|print)((?:${THINGS})s?|categories|password|profile|accounts?|login|cart|appointments?|payments?|bill)` +
  `|(login|logout|sign(?:in|up)|register|registration|home(?!page)|about|contact|profile|dashboard|cart|payment|main|${THINGS})(page|form|screen|list|table|details?|panel|dashboard|login|logout|home|profile|controller|window|menu|info|data|registration|signup|register))(?![a-z])`, "gi");

/** Before each capital that starts a word: "parseURL" → "parse URL", "listIDs" → "list IDs" and "Conv2D" → "Conv 2D". And "loginpage" → "login page", as many people write their first files. */
export const cutAtCapitals = (name: string) =>
  name
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(?![B-Z]s(?!\p{Ll}))(?=\p{Lu}\p{Ll})/gu, "$1 ") // "JSONAs" is two words, "IDs" is one
    .replace(/(?<!\d)([1-4]) D(?!\p{L})/gu, " $1D")
    .replace(JOINED, (_, does = "", what = "", place = "", kind = "") => `${does}${place} ${what}${kind}`);

// Names with a capital halfway that are one word all the same.
const ONE_WORD = ("WiFi GitHub GitLab YouTube JavaScript TypeScript jQuery iPhone iPad iTunes iCloud iFrame iOS macOS MySQL PostgreSQL SQLite MongoDB GraphQL " +
  "OAuth OpenAI OpenGL WebGL PayPal LinkedIn WordPress WhatsApp IPv4 IPv6 IPinfo").split(" ");
const WRITTEN = new Map(ONE_WORD.map((name) => [name.toLowerCase(), name]));
const CUT_APART = new RegExp(`\\b(${ONE_WORD.map((name) => cutAtCapitals(name).replace(" ", " ?")).join("|")})(?=\\d*\\b)`, "gi");
/** "you tube video" → "YouTube video" */
export const asOneWord = (text: string) => text.replace(CUT_APART, (name) => WRITTEN.get(name.replace(" ", "").toLowerCase())!);
/** The names in a text that are cut in two there: "get pay pal token" → ["paypal"] */
export const cutNamesIn = (text: string) => Array.from(text.matchAll(CUT_APART), ([name]) => name).filter((name) => name.includes(" ")).map((name) => name.replace(" ", "").toLowerCase());
export const startsAsOneWord = (name: string) => ONE_WORD.some((one) => name.toLowerCase().startsWith(one.toLowerCase()));
/** How a name like "openai" is really written: "OpenAI". */
export const writtenAs = (word: string) => WRITTEN.get(word.toLowerCase());
