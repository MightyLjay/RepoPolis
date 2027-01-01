// Which tables of the database a file writes in, by the SQL in its code: `INSERT INTO products (name) VALUES (…)`.
// Many first programs in Java, C#, Visual Basic and Python have windows called "Form3", and then this says what they're for.
import type { RepoFile } from "./types.ts";

export type Saves = NonNullable<RepoFile["saves"]>;

/** "books", "[Book Details]", "`orders`" and "dbo.users", where "dbo" says which part of the database it's in. Never only the start of "años". */
const TABLE = String.raw`(?:\[?\w{1,64}\]?\.)?(?:\[([^\]\n]{1,64})\]|[\x60"]?(\w{1,64})(?![\w\p{L}\uFFFD]))`;
const CHANGES: [Saves["how"], RegExp][] = [
  ["adds to", new RegExp(String.raw`\b(?:insert\s{1,9}(?:ignore\s{1,9})?|replace\s{1,9})into\s{1,9}${TABLE}`, "giu")],
  ["changes", new RegExp(String.raw`\bupdate\s{1,9}${TABLE}[\x60"]?\s{1,9}set\b`, "giu")],
  ["deletes from", new RegExp(String.raw`\bdelete\s{1,9}(?:[\w.,*]{1,100}\s{1,9})?from\s{1,9}${TABLE}`, "giu")],
];

/** The tables that this code writes in, and what it does with them. */
export function savesIn(code: string): Saves | undefined {
  const found = CHANGES.map(([how, words]) => ({ how, tables: Array.from(code.matchAll(words), ([, inBrackets, table]) => inBrackets ?? table) })).filter(({ tables }) => tables.length);
  // "APPOINTMENT" is the same table as "appointment".
  const seen = new Set<string>();
  const tables = found.flatMap((f) => f.tables).filter((table) => !seen.has(table.toLowerCase()) && seen.add(table.toLowerCase())).slice(0, 9);
  return tables.length ? { how: found.length === 1 ? found[0].how : "changes", tables } : undefined;
}

/** Texts stay, because the SQL is in them. Every ending is optional, so a missing one can't make this slow. */
const ON_ONE_LINE = String.raw`"(?:\\[^]|[^"\\\n])*(?:"|\\?$)|'(?:\\[^]|[^'\\\n])*(?:'|\\?$)`;
/** `"""a text of several lines"""`, and the same in C#: `@"…"`. */
const LONG = String.raw`"""[^]*?(?:"""|$(?![^]))|@\$?"(?:[^"]|"")*"?`;
const LIKE_C = new RegExp(`${LONG}|${ON_ONE_LINE}|\`(?:\\\\[^]|[^\`\\\\])*\`?|/\\*[^]*?(?:\\*/|$(?![^]))|//.*`, "gm");
/** In Python, a text right after "def add():" or at the top of the file says what that's for. */
const PYTHON = new RegExp(String.raw`("""|''')(?<=(?:(?<![^])|:[ \t]{0,9}\r?\n)\s{0,99}\1)[^]*?(?:\1|$(?![^]))|${LONG}|'''[^]*?(?:'''|$(?![^]))|${ON_ONE_LINE}|#.*`, "gm");
const BASIC = /"(?:[^"\n]|"")*"?|'.*/g;
const PROGRAMS: Record<string, RegExp> = { visual_basic: BASIC, python: PYTHON, ...Object.fromEntries(["c_sharp", "java", "kotlin", "javascript", "typescript", "tsx", "go", "dart"].map((language) => [language, LIKE_C])) };
/** Code that asks a database has one of these. */
const ASKS = /sql|execut|query|prepare|cursor|command|\bcmd/i;
const WRITES = /\b(?:into|update|delete)\s/i;
/** "Delete from favourites" can stand on a button, and "Can't insert into list" in a message. SQL starts with "delete" or "DELETE", or it has more of the words of SQL. */
const isSql = (text: string) => WRITES.test(text) && (/^[@$"'`\s]{0,99}(insert|INSERT|replace|REPLACE|update|UPDATE|delete|DELETE)\s/.test(text) || /\b(values|select|where|set)\b|\binto\s[^(]{1,99}\(/i.test(text));

/** The same for a program, in which only the texts hold SQL. */
export function savesInProgram(language: string, content: string): Saves | undefined {
  const notCode = Object.hasOwn(PROGRAMS, language) ? PROGRAMS[language] : undefined;
  if (!notCode || !WRITES.test(content) || !ASKS.test(content)) return undefined;
  const texts = Array.from(content.matchAll(notCode), ([found, docs]) => (!docs && (language === "visual_basic" ? /^"/ : /^@?\$?["'`]/).test(found) ? found : ""));
  // In "INSERT INTO books" & _ "VALUES (…)" one text goes on in the next.
  return savesIn(texts.filter(isSql).join("\n"));
}

/** What a file writes in the database, whether it's a page or a program. */
export const savesOf = ({ web, saves }: RepoFile): Saves | undefined => web?.saves ?? saves;
