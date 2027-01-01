// Remix, React Router, TanStack and Expo open a page by the name of its file: "routes/notes.$noteId.tsx" is the page at
// "/notes/$noteId". Nothing in the project uses those files, so without these rules each of them looks like the start of a program.
import type { RepoFile } from "./types.ts";

interface Rules {
  /** A file only follows these rules when it uses this package. Many other projects have a folder "routes" too. */
  tool: RegExp;
  /** What goes around every page of the site or the app. */
  frame: RegExp;
  pages?: RegExp;
}
const REMIX: Rules = { tool: /^(@remix-run\/(react|node|cloudflare|router)|react-router)$/, frame: /(^|\/)app\/root\.[jt]sx$/, pages: /(?:^|\/)app\/routes\/(.+)\.([jt]sx?)$/ };
const TANSTACK: Rules = { tool: /^@tanstack\/(react|solid)-(router|start)$/, frame: /(^|\/)routes\/__root\.[jt]sx$/, pages: /(?:^|\/)routes\/(.+)\.([jt]sx?)$/ };
const EXPO: Rules = { tool: /^expo-router$/, frame: /(^|\/)app\/_layout\.[jt]sx$/ };

type File = Pick<RepoFile, "path" | "external" | "symbols">;
/** "logout.tsx" with only a "loader" and an "action" shows nothing: parts of the screen start with a capital. */
const drawsNothing = ({ symbols }: File) => !!symbols?.length && !symbols.some((s) => /^\p{Lu}/u.test(s.name));
const rulesFor = ({ external }: File) => [REMIX, TANSTACK, EXPO].find(({ tool }) => external.some((name) => tool.test(name)));

/** True for the file that goes around every page. */
export const isFrame = (file: File) => !!rulesFor(file)?.frame.test(file.path);

export interface PageByFile {
  is: "page" | "frame" | "answer";
  address: string;
}

/** What visitors find at which address, by the name of this file. Nothing when it only helps a page that lies next to it. */
export function pageByFile(file: File): PageByFile | undefined {
  const rules = rulesFor(file);
  if (!rules) return undefined;
  if (rules.frame.test(file.path)) return { is: "frame", address: "/" };
  const [, name, ending] = rules.pages?.exec(file.path) ?? [];
  // "login.server.ts" and "login.test.ts" belong to a page, and a name between [ and ] has rules of its own.
  if (!name || /[[\]]|[.-](server|client|test|spec|stories|lazy)$|(^|\/)(-|__)/.test(name)) return undefined;
  const parts = name.split(/[/.]/), last = parts.at(-1)!;
  // "_auth" and "(app)" only group pages: they aren't in the address. "notes_" is "notes" without its frame.
  const own = parts.filter((part) => !/^(_.*|\(.*\)|index|route)$/.test(part)).map((part) => (part === "$" ? "*" : part.replace(/[_+]$/, "")));
  const address = `/${own.join("/")}`;
  if (last === "_layout" || (last === "route" && rules === TANSTACK)) return { is: "frame", address };
  if (last === "route" && !own.length) return undefined;
  return { is: ending.endsWith("x") && !drawsNothing(file) ? "page" : "answer", address };
}
