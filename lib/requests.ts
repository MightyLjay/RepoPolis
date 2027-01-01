// Which file of the server answers when a page asks for "/api/orders". The two halves of a website never import each
// other: the page only knows an address, and the server says in another place which code belongs to that address. This
// file reads servers in JavaScript: Express and others like it, Nest, and the files that answer in Next.js, Nuxt and
// SvelteKit. The ones in other languages are in lib/server-addresses.ts.
import { isTest } from "./files.ts";
import type { ReadFile } from "./names.ts";
import { closest, dirOf } from "./paths.ts";
import type { Resolver } from "./resolve.ts";
import { addressesTaken, isServerLanguage, type Taken } from "./server-addresses.ts";

/** An address that the server knows, cut at its slashes. "*" stands for a part that can be anything, and "**" for all the rest. */
interface Answer {
  parts: string[];
  /** "get", or "" when it answers all of them. */
  method: string;
  file: string;
  /** The folder that its server stands in. A project can hold many servers, such as one for every lesson of a course. */
  home: string;
  /** It answers because of where the file is, not because a program said so. */
  byPlace?: true;
}
/** The addresses of a server as a tree, with one step for every part. */
interface Place {
  answers: Answer[];
  next: Map<string, Place>;
}
/** One router puts another one behind the start of an address. */
interface Mount {
  start: string;
  file: string;
}

const METHOD = "get|post|put|patch|delete";
/** More than this and it's a file that a tool made. */
const LONGEST = 300_000;
/** The same for one file that puts so many routers behind addresses. */
const MOST_MOUNTS = 500;
const IN_SCRIPTS = new Set(["javascript", "typescript", "tsx"]);
const ASKS = new Set([...IN_SCRIPTS, "vue", "svelte", "astro", "html"]);

/** "const router = express.Router()": this name takes addresses. Next.js has "useRouter()", which doesn't. */
const MAKES_ROUTER = /\b(?:const|let|var)\s{1,9}([\w$]{1,60})\s{0,9}(?::[^=\n]{1,100})?=\s{0,9}(?:(?:module\.)?exports\s{0,9}=\s{0,9})?(?:await\s{1,9})?(?:new\s{1,9})?(?:express(?:\.Router)?|Router|KoaRouter|Koa|OpenAPIHono|Hono|[Ff]astify|Elysia|polka|restify\.createServer)\s{0,9}(?:<[^()\n]{0,200}>)?\(/g;
/** The program that opens a server, also when other files say which addresses it takes. */
const OPENS_SERVER = /=\s{0,9}(?:await\s{1,9})?(?:new\s{1,9})?(?:express|Koa|Hono|OpenAPIHono|[Ff]astify|Elysia|polka|restify\.createServer)\s{0,9}(?:<[^()\n]{0,200}>)?\(/;
/** A function gets the router from somewhere else: "module.exports = (app) => { app.get("/orders", …) }". */
const LIKE_A_ROUTER = /^(app|router|server|fastify|routes?|\w+Router|\w+Routes)$/;
const TAKES = new RegExp(String.raw`(?:\b([\w$]{1,60})|\))\s{0,40}\.\s{0,9}(${METHOD}|del|all|route)\s{0,9}(?:<[^()\n]{0,200}>)?\(\s{0,40}(["'\x60])([^"'\x60\n]{0,200})\3\s{0,40}([,)])`, "g");
const MOUNTS = /\.\s{0,9}(use|route|register)\s{0,9}\(/g;
/** A list of routers that a loop goes through: { path: "/auth", route: authRoute }. */
const LISTED = /\bpath\s{0,9}:\s{0,9}(["'`])(\/[^"'`\n]{0,100})\1\s{0,9},\s{0,9}(?:route|router|routes|handler)\s{0,9}:\s{0,9}([\w$]{1,60})/g;
/** What a router says about all of its addresses: new Router({ prefix: "/orders" }), router.prefix("/orders") and new Hono().basePath("/api"). */
const OWN_START = /(?:\(\s{0,9}\{[^{}()]{0,200}?\bprefix\s{0,9}:|\.(?:prefix|basePath)\s{0,9}\()\s{0,9}(["'`])(\/[^"'`\n]{0,200})\1/;

const CONTROLLER = /@Controller\(\s{0,40}(?:\{[^{}]{0,200}?\bpath\s{0,9}:\s{0,9})?(?:(["'`])([^"'`\n]{0,200})\1)?/;
const IN_CONTROLLER = /@(Get|Post|Put|Patch|Delete|All)\(\s{0,40}(?:(["'`])([^"'`\n]{0,200})\2)?\s{0,40}\)/g;

/** Files that answer the address they're at. */
const BY_PLACE: RegExp[] = [
  /(?:^|\/)app\/((?:.+\/)?)route\.[jt]sx?$/,
  /(?:^|\/)pages\/(api\/.+)\.[jt]sx?$/,
  /(?:^|\/)src\/routes\/((?:.+\/)?)\+server\.[jt]s$/,
  /(?:^|\/)server\/(?:routes\/)?((?:api\/)?.+)\.[jt]s$/,
];

const IMPORTS = /\bimport\s{1,9}(?:type\s{1,9})?([\w$*{][^"';]{0,1500}?)\s{0,9}from\s{0,9}["']([^"'\n]{1,300})["']/g;
const REQUIRES = /\b(?:const|let|var)\s{1,9}([\w$]{1,60}|\{[^{}]{1,500}\})\s{0,9}=\s{0,9}require\(\s{0,9}["']([^"'\n]{1,300})["']/g;
const PASSES_ON = /\bexport\s{0,9}(\*|\{[^{}]{1,500}\})\s{0,9}from\s{0,9}["']([^"'\n]{1,300})["']/g;

/** A name that stands for an address: "const ORDERS_URL = '/api/orders'", "private url = 'http://localhost:3000/api'" and "LOGIN: '/auth/login'". */
const NAMED = /\b([\w$]{2,60})\s{0,9}(?::\s{0,9}string\s{0,9})?[:=]\s{0,9}(?=(["'`])(?:https?:\/\/|\/|\$\{))/g;
const CALLS = /[\w$][\w$.]{0,80}\s{0,3}(?:<[^()"'`;\n]{0,200}>)?\(/g;
/** The functions that ask a server for something, by their last name: axios.get, $fetch, useSWR, apiFetch, this.http.post. */
const ASKING = new RegExp(String.raw`^(?:${METHOD}|del|request|ajax|getJSON|\$?fetch\w*|axios\w*|ky|got|use(?:Fetch|LazyFetch|SWR|Query|Axios|Request)\w*)$|(?:[Ff]etch\w*|Api|API|Url|URL|[Rr]equest|[Aa]jax|[Hh]ttp|[Aa]xios|[Cc]lient)$|^(?:api|http|request|fetch|client|axios)\w*$`);
/** These take addresses too, but lead to another page without asking the server, or belong to the server itself. */
const NO_REQUEST = /^(?:navigate|redirect|push|replace|goto|route|use|describe|it|test|expect|join|resolve|require|import|test|includes|startsWith|endsWith|match|split|indexOf|append|pathToFileURL|fileURLToPath)$|[Rr]edirect/;
const NAMED_URL = /\b(?:url|endpoint|action|hx-(?:get|post|put|patch|delete))\s{0,3}[:=]\s{0,3}(?=["'`\w$])/g;
/** Redux Toolkit: query: (id) => `/orders/${id}`. */
const IN_QUERY = /\bquery\s{0,3}:\s{0,3}\(?[\w$,{}: ]{0,80}\)?\s{0,3}=>\s{0,3}(?=["'`])/g;
/** A line of a type only says what an address looks like: "url: '/api/v1/items/';". */
const IN_TYPE = /\burl\s{0,3}:\s{0,3}(?=(["'])[^"'\n]{0,200}\1\s{0,3};)/g;
/** Any other text with such an address in it. Not one that settings are listed under: { "/api/orders": … }. */
const PLAIN = /(["'`])\/api\/[\w$][^"'`\n]{0,200}\1(?!\s{0,9}:)/g;

/** Where a site stands while people work on it, or with a free host. Any other site belongs to someone else. */
const OWN_SITE = /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|[\w.-]{1,100}\.(?:herokuapp\.com|onrender\.com|vercel\.app|netlify\.app|railway\.app|up\.railway\.app|cyclic\.app|fly\.dev))(?::\d{1,5})?(?=\/|$)/;

/** The parts of an address, without what every address of a server starts with: "/api/v1/orders/:id" is orders and anything. */
export function partsOf(address: string): string[] {
  const parts = address.split(/[?#]/)[0].split("/").filter(Boolean).map((part) => {
    if (/^\*\*|^\[{1,2}\.{3}|^:\w+\*$|^<path:|^\{\*/.test(part)) return "**";
    if (/^[:*<]|^[[{(]|^\$\{/.test(part)) return "*";
    // "orders${query}" is about orders, and nobody knows what "photo-${id}" is.
    const at = part.indexOf("${");
    return at < 0 ? part.toLowerCase() : /[\w]$/.test(part.slice(0, at)) ? part.slice(0, at).toLowerCase() : "*";
  });
  while (/^(api|rest|v\d{1,2})$/.test(parts[0] ?? "")) parts.shift();
  return parts;
}

/** Code that someone turned off still has addresses in it. */
const withoutNotes = (content: string) => content.replace(/^[ \t]*(?:\/\/|\*|\/\*).*$/gm, "");

/** "{ orders, users as people }" and "orders": the names a file gets, with what they're called where they come from. */
function namesIn(list: string): [string, string][] {
  const [, whole = "", some = ""] = /^\s*(?:\*\s*as\s+)?([\w$]*)[\s,]*(?:\{([^}]*)\}?)?/.exec(list) ?? [];
  const names: [string, string][] = whole ? [[whole, "default"]] : [];
  for (const one of some.split(",")) {
    const [from, to] = one.trim().replace(/^type\s+/, "").split(/\s+as\s+|\s*:\s*/);
    if (from) names.push([to ?? from, from]);
  }
  return names;
}

export class Requests {
  private readonly answers: Place = { answers: [], next: new Map() };
  private readonly servers = new Set<string>();
  /** The files that say which addresses they answer. The ones that answer because of where they are, aren't in it. */
  readonly answering: ReadonlySet<string>;
  /** Every folder with a server somewhere in it: the ones that a program opens, and the ones of Next.js and others like it. */
  private readonly opened = new Set<string>();
  private readonly placed = new Set<string>();
  private readonly files: Map<string, ReadFile>;
  /** Names in capitals with the address they stand for, in the whole project. "" when two files disagree. */
  private readonly named = new Map<string, string>();

  constructor(read: ReadFile[], private readonly resolver: Resolver) {
    this.files = new Map(read.map((file) => [file.source.path, file]));
    const own = new Map<string, Taken[]>(), mounts = new Map<string, Mount[]>(), homes = new Map<string, string>();
    const routers = new Map<string, Map<string, string>>(), borrowed: { from: string; name: string; file: string }[] = [];
    for (const { source, language } of read) {
      const { path } = source;
      if (isServerLanguage(language) && source.content.length <= LONGEST && !isTest(path)) {
        const said = addressesTaken(language, source.content, path), fileOf = (spec: string) => {
          const r = this.resolver.resolve(language, spec, path);
          return r?.kind === "file" && r.to !== path ? r.to : undefined;
        };
        if (!said) continue;
        homes.set(path, said.home);
        if (said.takes.length) own.set(path, said.takes);
        if (said.routers) routers.set(path, said.routers);
        const passes = said.passes.slice(0, MOST_MOUNTS).map(({ start, spec }) => ({ start, file: fileOf(spec) })).filter((m): m is Mount => !!m.file);
        if (passes.length) mounts.set(path, passes);
        for (const spec of said.behind) {
          const from = fileOf(spec);
          if (from) borrowed.push({ from, name: spec.slice(spec.lastIndexOf(".") + 1), file: path });
        }
        continue;
      }
      if (!IN_SCRIPTS.has(language) || source.content.length > LONGEST || isTest(path)) continue;
      const place = placeOf(path);
      if (place) {
        this.add({ parts: partsOf(place.address), method: place.method, file: path, home: place.home, byPlace: true });
        continue;
      }
      const content = withoutNotes(source.content), found = [...this.takenBy(content), ...inController(content)];
      if (OPENS_SERVER.test(content)) this.isServer(path, dirOf(path), this.opened);
      const behind = /\.\s{0,9}(?:use|route|register)\s{0,9}\(|\broute\w*\s{0,9}:/.test(content) ? this.mountedBy(content, language, path) : [];
      if (found.length) own.set(path, found);
      if (behind.length) mounts.set(path, behind);
    }
    // "auth/__init__.py" makes the router that "auth/routes.py" fills.
    for (const { from, name, file } of borrowed) mounts.set(from, [...(mounts.get(from) ?? []), { start: routers.get(from)?.get(name) ?? "", file }]);
    // From the file that opens the server to the routers behind it, and on to the ones behind those.
    const starts = new Map<string, Map<string, string>>(), behind = new Set([...mounts.values()].flat().map((m) => m.file));
    const go = (path: string, start: string, home: string, depth: number) => {
      const known = starts.get(path) ?? new Map<string, string>();
      if (known.has(start) || known.size >= 8 || depth > 6) return;
      starts.set(path, known.set(start, home));
      for (const m of mounts.get(path) ?? []) if (m.file !== path) go(m.file, `${start}/${m.start}`, home, depth + 1);
    };
    for (const path of new Set([...mounts.keys(), ...own.keys()])) if (!behind.has(path)) go(path, "", homes.get(path) ?? dirOf(path), 0);
    for (const [path, found] of own) for (const [start, home] of starts.get(path) ?? [["", homes.get(path) ?? dirOf(path)]]) {
      for (const { parts, method } of found) this.add({ parts: partsOf([start, ...parts].join("/")), method, file: path, home });
    }
    for (const path of mounts.keys()) this.servers.add(path);
    this.answering = new Set(own.keys());
    if (!this.answers.next.size) return;
    for (const { source, language } of read) {
      if (!IN_SCRIPTS.has(language) || source.content.length > LONGEST) continue;
      for (const [name, address] of addressesIn(source.content)) if (/^[A-Z][A-Z\d_]+$/.test(name)) this.named.set(name, (this.named.get(name) ?? address) === address ? address : "");
    }
  }

  private add(answer: Answer) {
    // An address of only unknown parts would answer everything.
    if (!answer.parts.some((part) => !part.startsWith("*"))) return;
    this.isServer(answer.file, answer.home, answer.byPlace ? this.placed : this.opened);
    let place = this.answers;
    for (const part of answer.parts) {
      if (!place.next.has(part)) place.next.set(part, { answers: [], next: new Map() });
      place = place.next.get(part)!;
      if (part === "**") break;
    }
    const last = place.answers.at(-1);
    if (last?.file !== answer.file || last.method !== answer.method) place.answers.push(answer);
  }

  private isServer(file: string, home: string, folders: Set<string>) {
    this.servers.add(file);
    for (let folder = home; !folders.has(folder); folder = dirOf(folder)) folders.add(folder);
  }

  /** The addresses that a file with a router takes, as it says them itself. */
  private takenBy(content: string): Taken[] {
    if (!/\.\s{0,9}(get|post|put|patch|delete|del|all|route)\s{0,9}[(<]/.test(content)) return [];
    const made = new Set(Array.from(content.matchAll(MAKES_ROUTER), (m) => m[1]));
    const start = OWN_START.exec(content)?.[2] ?? "";
    const found: Taken[] = [];
    for (const [, name = "", method, , address, after] of content.matchAll(TAKES)) {
      // router.route("/:id") takes an address. Hono's app.route("/orders", orders) hands it to another file.
      const takes = method === "route" ? after === ")" && (made.has(name) || LIKE_A_ROUTER.test(name)) : name ? made.has(name) || (LIKE_A_ROUTER.test(name) && after === ",") : made.size > 0 && address.startsWith("/");
      if (!takes || (address && !address.startsWith("/") && !address.startsWith("*"))) continue;
      found.push({ parts: [start, address], method: /^(all|route)$/.test(method) ? "" : method.replace(/^del$/, "delete") });
    }
    return found;
  }

  /** The routers that a file puts behind the start of an address. */
  private mountedBy(content: string, language: string, path: string): Mount[] {
    const from = new Map<string, string>();
    const learn = (list: string, spec: string) => {
      const r = this.resolver.resolve(language, spec, path);
      if (r?.kind === "file") for (const [name, called] of namesIn(list)) from.set(name, this.passedOn(r.to, called));
    };
    for (const [, list, spec] of content.matchAll(IMPORTS)) learn(list, spec);
    for (const [, list, spec] of content.matchAll(REQUIRES)) learn(list, spec);
    const found: Mount[] = [];
    const add = (start: string, file: string | undefined) => {
      if (file && IN_SCRIPTS.has(this.files.get(file)?.language ?? "")) found.push({ start, file });
    };
    let left = MOST_MOUNTS;
    for (const m of content.matchAll(MOUNTS)) {
      if (!left--) break;
      const said = content.slice(m.index + m[0].length, m.index + m[0].length + 400).split(/\)\s*;|\)\s*\n\s*[\w$]+\s*[.(=]|\n\s*\n/)[0];
      const start = /^\s*(["'`])(.*?)\1/.exec(said)?.[2] ?? /\bprefix\s*:\s*(["'`])(.*?)\1/.exec(said)?.[2] ?? "";
      if (m[1] === "route" && !start) continue;
      for (const [name] of said.replace(/(["'`]).*?\1/g, "").matchAll(/[\w$]+/g)) add(start.replace(/\$\{[^}]*\}/g, ""), from.get(name));
      for (const [, spec] of said.matchAll(/(?:require|import)\(\s*["']([^"'\n]{1,300})["']/g)) {
        const r = this.resolver.resolve(language, spec, path);
        if (r?.kind === "file") add(start, r.to);
      }
    }
    for (const [, , start, name] of content.matchAll(LISTED)) add(start, from.get(name));
    return found;
  }

  /** "import { authRouter } from './routes'" can lead to an "index.ts" that only passes it on. */
  private passedOn(path: string, name: string, depth = 0): string {
    const file = this.files.get(path);
    if (!file || depth > 3 || !/^(index|mod)\.\w+$/.test(path.slice(path.lastIndexOf("/") + 1))) return path;
    for (const [, list, spec] of file.source.content.matchAll(PASSES_ON)) {
      const said = list === "*" ? undefined : namesIn(list).find(([to]) => to === name);
      if (list !== "*" && !said) continue;
      const r = this.resolver.resolve(file.language, spec, path);
      if (r?.kind !== "file") continue;
      if (said) return this.passedOn(r.to, said[1], depth + 1);
      if (this.files.get(r.to)?.refs.symbols?.some((s) => s.name === name)) return r.to;
    }
    return path;
  }

  /** The files that answer when this one asks the server for something. */
  askedBy({ source, language }: ReadFile): string[] {
    const { path, content } = source;
    if (!this.answers.next.size || !ASKS.has(language) || content.length > LONGEST || isTest(path)) return [];
    const text = withoutNotes(content), names = new Map(addressesIn(text)), isServer = this.servers.has(path);
    const found = new Set<string>(), seen = new Set<number>();
    /** "axios.delete('/api/orders')" is read once, with its method. */
    const isNew = (at: number) => {
      while (/\s/.test(text[at] ?? "")) at++;
      return seen.size < seen.add(at).size;
    };
    const ask = (at: number, method = "") => {
      if (!isNew(at)) return;
      const address = this.addressAt(text, at, names);
      const file = address === undefined ? undefined : this.answerTo(address, method, path);
      if (file && file !== path) found.add(file);
    };
    for (const m of text.matchAll(CALLS)) {
      const name = m[0].replace(/\s*(<[^]*)?\($/, ""), last = name.slice(name.lastIndexOf(".") + 1);
      if (NO_REQUEST.test(last)) {
        isNew(m.index + m[0].length); // redirect("/api/orders")
        continue;
      }
      // On the server itself, "router.get(…)" takes an address.
      if (!(ASKING.test(last) || /(^|\.)(axios|api\w*|http|client)\./i.test(name)) || (isServer && !/fetch|axios/i.test(name))) continue;
      ask(m.index + m[0].length, new RegExp(`^(?:${METHOD})$`).test(last) ? last : "");
    }
    if (isServer) return [...found];
    for (const m of text.matchAll(IN_TYPE)) isNew(m.index + m[0].length);
    for (const pattern of [NAMED_URL, IN_QUERY]) for (const m of text.matchAll(pattern)) ask(m.index + m[0].length);
    for (const m of text.matchAll(PLAIN)) {
      // "ORDERS_URL = '/api/orders'" asks for nothing yet. The file that uses this name does.
      const name = /\b([A-Z][A-Z\d_]+)\s*[:=]\s*$/.exec(text.slice(Math.max(0, m.index - 80), m.index))?.[1];
      if (!name || !this.named.get(name)) ask(m.index);
    }
    return [...found];
  }

  /**
   * The address in the code at this place: "/orders/" + id, `${API}/orders`, or a name that stands for one. A part that
   * nobody can know becomes "${}". Undefined when there's no address.
   */
  private addressAt(text: string, at: number, names: Map<string, string>): string | undefined {
    let said = "", i = at;
    for (let term = 0; term < 5; term++) {
      while (/\s/.test(text[i] ?? "") && i < at + 400) i++;
      const quote = text[i];
      if (quote === '"' || quote === "'" || quote === "`") {
        const end = text.indexOf(quote, i + 1);
        if (end < 0 || end - i > 300 || text.slice(i, end).includes("\n")) return undefined;
        said += text.slice(i + 1, end);
        i = end + 1;
      } else {
        const [, name, isCalled] = /^([\w$][\w$.]{0,80})(\s*\()?/.exec(text.slice(i, i + 90)) ?? [];
        if (!name || isCalled) {
          if (!said) return undefined;
          said += "${}";
          break;
        }
        said += `\${${name}}`;
        i += name.length;
      }
      while (/[ \t\r\n]/.test(text[i] ?? "") && i < at + 400) i++;
      if (text[i] !== "+") break;
      i++;
    }
    // Pages that a server fills in: "/orders/<%= order.id %>", "/orders/{{id}}" and "/orders/#{id}".
    // Spring's own pages write "@{/orders/{id}(id=${order.id})}".
    let address = said.replace(/^@\{([^()]*)(?:\(.*)?\}$/, "$1").replace(/<%.*?%>|\{\{.*?\}\}|#\{.*?\}/g, "${}");
    for (let round = 0; round < 3; round++) {
      address = address.replace(/\$\{\s*([\w$.]{1,80})\s*\}/g, (whole, name: string) => {
        const last = name.slice(name.lastIndexOf(".") + 1);
        return names.get(last) || this.named.get(last) || whole;
      });
    }
    // What comes first and can't be known is where the server is.
    address = address.replace(/^\$\{[^}]*\}(?=\/|$)/, "").replace(/^\$\{[^}]*\}(?=\w)/, "/").replace(OWN_SITE, "");
    if (/^[a-z]+:|^\/\//i.test(address)) return undefined;
    return address.startsWith("/") ? address : /^[\w-]+\//.test(address) ? `/${address}` : undefined;
  }

  private answerTo(address: string, method: string, from: string): string | undefined {
    const asked = partsOf(address);
    if (!asked.some((part) => !part.startsWith("*"))) return undefined;
    // Only the server that stands closest: the page of lesson 11 doesn't ask the server of lesson 10.
    const near = (folders: Set<string>) => {
      let folder = dirOf(from);
      while (folder && !folders.has(folder)) folder = dirOf(folder);
      return folder && `${folder}/`;
    };
    const opened = near(this.opened), placed = near(this.placed);
    let best: Answer[] = [], most = 0;
    for (const [answers, same] of matches(this.answers, asked)) {
      const fit = same < most || !same ? [] : answers.filter((a) => (!method || !a.method || a.method === method) && `${a.home}/`.startsWith(a.byPlace ? placed : opened));
      if (fit.length) [best, most] = [same > most ? fit : [...best, ...fit], same];
    }
    // Two servers that could both answer, and nothing says which one this page belongs to.
    return new Set(best.map((a) => a.home)).size === 1 ? closest([...new Set(best.map((a) => a.file))], from) : undefined;
  }
}

/** Everything that could answer, with how many words are the same. A server with 2,000 addresses isn't gone through one by one. */
function* matches(place: Place, asked: string[], at = 0, same = 0): Generator<[Answer[], number]> {
  const rest = place.next.get("**");
  if (rest) yield [rest.answers, same];
  if (at === asked.length) yield [place.answers, same];
  else for (const part of new Set([asked[at], "*"])) {
    const next = place.next.get(part);
    if (next) yield* matches(next, asked, at + 1, part === "*" ? same : same + 1);
  }
}

/** Every name in a file that stands for an address. */
function addressesIn(content: string): [string, string][] {
  const found: [string, string][] = [];
  for (const m of content.matchAll(NAMED)) {
    const at = m.index + m[0].length, end = content.indexOf(m[2], at + 1);
    const address = end > 0 && end - at < 300 ? content.slice(at + 1, end) : "";
    if (address && !address.includes("\n")) found.push([m[1], address]);
  }
  return found;
}

/** A controller of Nest: @Controller("orders") with @Get(":id") in it. */
function inController(content: string): Taken[] {
  const start = content.includes("@Controller(") ? CONTROLLER.exec(content) : null;
  return start ? Array.from(content.matchAll(IN_CONTROLLER), ([, method, , address = ""]) => ({ parts: [start[2] ?? "", address], method: method === "All" ? "" : method.toLowerCase() })) : [];
}

/** "app/api/orders/[id]/route.ts" answers "/api/orders/3", and Nuxt has the method in the name: "server/api/orders.post.ts". */
function placeOf(path: string): (Pick<Answer, "method" | "home"> & { address: string }) | undefined {
  for (const pattern of BY_PLACE) {
    const hit = pattern.exec(path), place = hit?.[1];
    if (!hit || place === undefined) continue;
    if (pattern === BY_PLACE[3] && !/(^|\/)server\/(api|routes)\//.test(path)) return undefined;
    const method = /\.(get|post|put|patch|delete)$/.exec(place)?.[1] ?? "";
    const parts = place.replace(/\.(get|post|put|patch|delete)$/, "").split("/").filter((part) => part && !/^\(.*\)$|^@/.test(part));
    if (parts.at(-1) === "index") parts.pop();
    return { address: parts.join("/"), method, home: path.slice(0, hit.index) };
  }
}
