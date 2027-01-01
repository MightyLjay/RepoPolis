// Finds the files that answer requests: the list of addresses, what runs before an answer, and the code that gives it.
// "How are requests handled?" is about them, and not about "LoginRequest.php", which only says what's in a request.
import { isSupporting, isTest } from "./files.ts";
import type { RepoFile, RepoMap } from "./types.ts";
import { cutAtCapitals, nameOfFile } from "./words.ts";

const ANSWERS = "It answers requests.";
/** What such a file does, by the last word of its name or of the folder it's in. */
const JOBS: [name: RegExp, does: string][] = [
  [/^(routes?|routers?|routing|urls)$/, "It says which address leads to which code."],
  [/^middlewares?$/, "It runs before a request is answered."],
  [/^(endpoints?|controllers?|handlers?|servlets?|views|resource)$/, ANSWERS],
];
/** In Python "views.py" and "urls.py" are the pages of a site and their addresses. In other languages "views/" says what pages look like. In Java "OrderResource" answers, and elsewhere it can be anything. */
const ONLY_IN = new Map([["views", /^python$/], ["urls", /^python$/], ["resource", /^(java|kotlin)$/]]);
/** "errorHandler.js" is about what goes wrong. "EventHandler" waits for something else than a request. And a request itself doesn't answer, but "routes/help-requests.js" does. */
const SOMETHING_ELSE = /(error|exception|event|click|signal|message|command|query)s?[-_. ]?handlers?$|(request|response|dto|exception|error)$/i;
/** Something has to say that it's a server. A game has a "PlayerController", and the routes of an app on a phone lead to its screens. */
const SERVERS: Record<string, RegExp | null> = {
  javascript: /^(express([-/].+)?|koa|@koa\/.+|fastify|hono|restify|polka|@hapi\/hapi|@nestjs\/.+|next|next-auth|nitropack|h3)$/,
  python: /^(django|flask|fastapi|starlette|rest_framework|ninja|tornado|aiohttp|sanic|bottle|falcon|pyramid|quart|litestar)\b/,
  java: /springframework|servlet|\.ws\b|micronaut|quarkus|ktor|sparkjava|javalin/,
  c_sharp: /^(Microsoft|Ardalis|FastEndpoints|Carter|MinimalApi)\b/,
  go: /^(net\/http|github\.com\/(gin-gonic|labstack|go-chi|gofiber|gorilla|julienschmidt)\/.+)$/,
  rust: /^(actix|axum|rocket|warp|hyper|tide|poem)/,
  php: null, ruby: null,
};
/** Next.js, Nuxt and SvelteKit answer requests in files at these places, whatever they use. */
const BY_PLACE = /(^|\/)(app|pages)\/(.+\/)?route\.[jt]s$|(^|\/)(pages|server)\/(api|routes)\/.+\.[jt]sx?$|(^|\/)\+server\.[jt]s$/;
/** What a visitor sees when something goes wrong. That's seldom how a request is handled. */
const WHEN_IT_GOES_WRONG = /(error|exception|crash|denied)[^/]*$|(^|\/)exceptions?\//i;
/** Laravel puts these in every project, so they say little about this one. */
const IN_EVERY_LARAVEL = /(^|\/)Http\/(Controllers\/Controller|Middleware\/(Authenticate|CheckForMaintenanceMode|EncryptCookies|PreventRequestsDuringMaintenance|RedirectIfAuthenticated|TrimStrings|TrustHosts|TrustProxies|ValidateSignature|VerifyCsrfToken))\.php$/;

/** The list of all addresses, in Laravel, CodeIgniter, Rails and many servers in JavaScript. It's the first thing to read. */
const ADDRESSES = /(^|\/)(routes\/(web|api)\.php|config\/routes\.(php|rb)|(routes?|router)(\/index)?\.[jt]s)$/;

const lastWord = (name: string) => cutAtCapitals(name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).at(-1) ?? "";

export interface Answering {
  /** How much the file tells about it: usually 1. */
  tells: number;
  /** "It answers requests." */
  does: string;
}

/** The files that have a part in answering requests. Empty for a library, an app or a game. */
export function answeringFiles(map: RepoMap, isInBrowser: (file: RepoFile) => boolean): Map<string, Answering> {
  const asked = new Set(map.edges.filter((e) => e.asks && !isTest(e.from)).map((e) => e.to));
  const languageOf = ({ language }: RepoFile) => ({ typescript: "javascript", kotlin: "java" })[language as string] ?? language;
  const jobOf = (file: RepoFile, words: string[]) => words.filter((word) => ONLY_IN.get(word)?.test(file.language) ?? true).map((word) => JOBS.find(([name]) => name.test(word))?.[1]).find(Boolean);
  const byName = (file: RepoFile) => {
    const name = nameOfFile(file.path).replace(/\.\w+$/, ""), around = file.path.split("/").slice(-4, -1).reverse();
    // "routes/api/v1/users.js" is in "routes", but "routes/auth/token.js" can be anything that the addresses need.
    const near = around.findIndex((folder) => !/^(api|v\d+|admin|public|private)$/i.test(folder));
    const folders = around.filter((folder, i) => !SOMETHING_ELSE.test(folder) && (i <= near || /(controller|handler|servlet|middleware)s?$/i.test(folder)));
    return SOMETHING_ELSE.test(name) ? undefined : jobOf(file, [name, ...folders].map(lastWord));
  };
  const code = map.files.filter((f) => languageOf(f) in SERVERS && f.parsedBy !== "none" && f.bytes && !f.made && !f.library && !/\.d\.[cm]?ts$/.test(f.path) && !isSupporting(f.path));
  // "ArticlesApi.java" and "rest/article.go" have names that could mean anything, but the code in them takes addresses.
  const sure = code.filter((f) => f.answers || asked.has(f.path) || (languageOf(f) === "javascript" && BY_PLACE.test(f.path)));
  const named = code.filter((f) => !isInBrowser(f) && !f.external.includes("UnityEngine") && byName(f));
  const proven = named.filter((f) => SERVERS[languageOf(f)] === null || f.external.some((name) => SERVERS[languageOf(f)]!.test(name)));
  // "user.controller.js" often has no package of its own that says so, but the list of addresses uses it. It uses "user.service.js" as well, which has another job.
  const before = new Set([...sure, ...proven].map((f) => f.path)), used = new Set(map.edges.filter((e) => e.type === "import" && before.has(e.from)).map((e) => e.to));
  return new Map([...sure, ...proven, ...named.filter((f) => used.has(f.path) && /(controller|handler|middleware)s?(\.\w+$|\/[^/]+$)/i.test(f.path))].map((file) => [
    file.path,
    { tells: ADDRESSES.test(file.path) ? 2 : IN_EVERY_LARAVEL.test(file.path) || WHEN_IT_GOES_WRONG.test(file.path) ? 0.3 : 1, does: byName(file) ?? ANSWERS },
  ]));
}
