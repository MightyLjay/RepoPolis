// Which addresses the code of a server takes, for servers that aren't written in JavaScript: Spring (Java and Kotlin),
// Flask, FastAPI and Django (Python), Laravel and Symfony (PHP), ASP.NET (C#) and Go. lib/requests.ts looks up what a page asks for.
import { dirOf } from "./paths.ts";

/** An address in pieces that belong behind each other, such as "/orders" from the class and "/{id}" from the function. */
export interface Taken {
  parts: string[];
  /** "get", or "" when it answers all of them. */
  method: string;
}
export interface Said {
  takes: Taken[];
  /** Other files that take the addresses behind this start. `spec` is the import that leads to them. */
  passes: { start: string; spec: string }[];
  /** The imports that its routers come from, when they're made in another file: "from app.auth import bp". */
  behind: string[];
  /** The routers it makes, with what they say about their own start: Blueprint("auth", url_prefix="/auth"). */
  routers?: Map<string, string>;
  /** The folder that the server stands in. */
  home: string;
}

const LANGUAGES: Record<string, (content: string, path: string) => Omit<Said, "home"> & { home?: string }> = {
  java: (content, path) => ({ ...only(inSpring(content)), home: before(path, /(?:^|\/)src\/main\//) }),
  kotlin: (content, path) => ({ ...only(inSpring(content)), home: before(path, /(?:^|\/)src\/main\//) }),
  python: inPython,
  php: (content, path) => ({ ...only([...inLaravel(content), ...inSymfony(content)]), home: before(path, /(?:^|\/)(?:routes|src\/Controller)\//) }),
  c_sharp: (content, path) => ({ ...only(inAspNet(content)), home: before(path, /(?:^|\/)Controllers\//) }),
  go: (content, path) => ({ ...only(inGo(content)), home: before(path, /(?:^|\/)(?:internal|cmd|pkg)\//) }),
};
export const isServerLanguage = (language: string) => language in LANGUAGES;

/** What a file of a server says about addresses. */
export function addressesTaken(language: string, content: string, path: string): Said | undefined {
  // Code that someone turned off still has addresses in it, and so does a description with an example. In older PHP they stand in a note: "* @Route("/orders")".
  const notes = language === "python" ? /^[ \t]*#.*$|("""|''')[^]*?\1/gm : language === "php" ? /^[ \t]*(?:\/\/|#(?!\[)).*$/gm : /^[ \t]*(?:\/\/|\*|\/\*).*$/gm;
  const said = LANGUAGES[language]?.(content.replace(notes, ""), path);
  return said && (said.takes.length || said.passes.length || said.routers?.size) ? { ...said, home: said.home ?? dirOf(path) } : undefined;
}

const only = (takes: Taken[]) => ({ takes, passes: [], behind: [] });
/** The part of a path in front of a well-known folder: "shop" for "shop/src/main/java/…". */
function before(path: string, folder: RegExp): string | undefined {
  const at = path.search(folder);
  return at < 0 ? undefined : path.slice(0, at);
}
const texts = (code: string) => Array.from(code.matchAll(/"([^"\n]{0,200})"|'([^'\n]{0,200})'/g), (m) => m[1] ?? m[2]);

/** What stands above the class goes in front of what stands above each of its functions. In C# not when that starts at the top itself: "/login". */
function insideClass(content: string, found: { at: number; address: string; method: string }[], fromTop = false): Taken[] {
  const start = /^[^\n"']{0,200}\b(?:class|interface)\s{1,9}\w/m.exec(content)?.index ?? 0;
  const above = found.filter((f) => f.at < start).map((f) => f.address), fronts = above.length ? above.slice(0, 5) : [""];
  return found.filter((f) => f.at >= start).flatMap(({ address, method }) => (fromTop && address.startsWith("/") ? [""] : fronts).map((front) => ({ parts: [front, address], method })));
}

/** Spring: @RequestMapping("/api/orders") above a class, and @GetMapping("/{id}") in it. Other servers in Java write @Path. */
function inSpring(content: string) {
  if (!/@(?:Rest)?Controller\b|@Path\s{0,9}\(/.test(content)) return [];
  // In JAX-RS a function without a @Path answers the address of its class.
  const whole = /@Path\s{0,9}\(/.test(content) ? [{ at: content.length, address: "", method: "" }] : [];
  return insideClass(content, Array.from(content.matchAll(/@(?:(Get|Post|Put|Patch|Delete|Request)Mapping\b|Path(?=\s{0,9}\())\s{0,9}(?:\(([^()]{0,400})\))?/g)).flatMap((m) => {
    const said = (m[2] ?? "").replace(/\b(?:produces|consumes|params|headers|name)\s{0,9}=\s{0,9}(?:\{[^}]{0,300}\}|\[[^\]]{0,300}\]|"[^"]{0,200}"|[\w.]{1,100})/g, "");
    const method = !m[1] || m[1] === "Request" ? (/\bmethod\s*=\s*[[{]?\s*(?:RequestMethod\.)?([A-Z]+)\s*[\]}]?\s*(?:,|$)/.exec(said)?.[1] ?? "") : m[1];
    const addresses = texts(said);
    return (addresses.length ? addresses : [""]).map((address) => ({ at: m.index, address, method: method.toLowerCase() }));
  }).concat(whole));
}

/** ASP.NET: [Route("api/[controller]")] above a class, and [HttpGet("{id}")] in it. Or without a class: app.MapGet("/orders", …). */
function inAspNet(content: string) {
  const takes: Taken[] = [];
  const name = /\bclass\s{1,9}(\w{1,80}?)(?:Api)?Controller\b/.exec(content)?.[1];
  if (name) {
    const found = Array.from(content.matchAll(/[[,]\s{0,9}(?:Http(Get|Post|Put|Patch|Delete)|Route)\b\s{0,9}(?:\(\s{0,9}(?:"([^"\n]{0,200})")?)?/g), (m) => ({ at: m.index, address: (m[2] ?? "").replace(/\[controller\]/gi, name).replace(/^~(?=\/)/, ""), method: (m[1] ?? "").toLowerCase() }));
    takes.push(...insideClass(content, found, true));
  }
  // FastEndpoints has a class for every address, and says it in there: Get("/orders/{id}"), or Get(OrderRequest.Route).
  if (/:\s{0,40}Endpoint(?:WithoutRequest)?\b/.test(content)) for (const m of content.matchAll(/^\s{0,40}(Get|Post|Put|Patch|Delete)\(\s{0,40}(?:"([^"\n]{0,200})"|[\w.]{1,100})\s{0,9}\);/gm)) takes.push({ parts: [m[2] ?? ""], method: m[1].toLowerCase() });
  const groups = new Map(Array.from(content.matchAll(/\b(\w{1,60})\s{0,9}=\s{0,9}\w{1,60}\.MapGroup\(\s{0,9}"([^"\n]{0,200})"/g), (m) => [m[1], m[2]]));
  for (const m of content.matchAll(/\b(\w{1,60})\s{0,40}\.Map(Get|Post|Put|Patch|Delete)\(\s{0,40}"([^"\n]{0,200})"/g)) takes.push({ parts: [groups.get(m[1]) ?? "", m[3]], method: m[2].toLowerCase() });
  return takes;
}

const GO_ON_THE_WEB = /"(?:net\/http|github\.com\/(?:gin-gonic\/gin|labstack\/echo|go-chi\/chi|gofiber\/fiber|gorilla\/mux|julienschmidt\/httprouter)(?:\/v\d{1,2})?)"/;
const GO_TAKES = /\b(\w{1,60})\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete|Any|All|Handle|HandleFunc|HandlerFunc)\(\s{0,40}(?:"([A-Z]{3,7})"\s{0,9},\s{0,40})?"(?:([A-Z]{3,7}) )?(\/[^"\n]{0,200})?"\s{0,9},/g;
const GO_GROUPS = /\b(\w{1,60})\s{0,9}:?=\s{0,9}(\w{1,60})\.(?:Group|PathPrefix)\(\s{0,40}"([^"\n]{0,200})"/g;
/** A function gets such a part of the router from another file, which knows what the addresses start with. */
const GO_BORROWS = /\b(\w{1,60})\s{1,9}\*?(?:gin\.(?:RouterGroup|IRoutes|IRouter)|echo\.Group|chi\.Router|fiber\.(?:Router|Group))\b/g;
/** These ask another server for something, or remember something under a name. */
const GO_ASKS = /client|^(?:req|request|res|resp|response|cache|redis|rdb|c|ctx)$/i;
/** Go: router.GET("/orders/:id", getOrder), also behind router.Group("/api"), and http.HandleFunc("/orders", orders). */
function inGo(content: string): Taken[] {
  if (!GO_ON_THE_WEB.test(content)) return [];
  const starts = new Map<string, string>(Array.from(content.matchAll(GO_BORROWS), (m) => [m[1], "**"]));
  for (const [, name, from, start] of content.matchAll(GO_GROUPS)) starts.set(name, `${starts.get(from) ?? ""}/${start}`);
  // In Chi the addresses stand inside each other: r.Route("/orders", func(r chi.Router) { r.Get("/{id}", getOrder) }).
  const isNested = /\.Route\(\s{0,40}"/.test(content);
  return Array.from(content.matchAll(GO_TAKES)).filter((m) => !GO_ASKS.test(m[1])).map(([, name, call, first, before, address = ""]) => {
    const method = (first ?? before ?? (/^(any|all|handle)/i.test(call) ? "" : call)).toLowerCase();
    const start = isNested ? "**" : (starts.get(name) ?? "");
    return { parts: start.startsWith("**") ? ["**"] : [start, address], method }; // without its start, "/new" could be anybody's
  });
}

/** Symfony: #[Route('/orders')] or @Route("/orders") above a class and its functions. */
function inSymfony(content: string) {
  if (!/\bclass\s{1,9}\w{1,80}Controller\b/.test(content)) return [];
  return insideClass(content, Array.from(content.matchAll(/(?:#\[|@)Route\(\s{0,40}(?:path\s{0,9}[:=]\s{0,9})?["']([^"'\n]{0,200})["']/g), (m) => ({ at: m.index, address: m[1], method: "" })));
}

const IN_ROUTES = /(["'])((?:(?!\1)[^\\\n]|\\.){0,300})\1|[{};]|(?:\bRoute::|->)\s{0,40}(\w{1,30})\s{0,9}\(/g;
/** Laravel: Route::get('/orders/{id}', …), also inside Route::prefix('shop')->group(function () { … }). */
function inLaravel(content: string) {
  const takes: Taken[] = [];
  if (!content.includes("Route::")) return takes;
  const around: string[] = [];
  let next = "", call = "", last = "";
  for (const [token, quote, text = "", name] of content.matchAll(IN_ROUTES)) {
    if (name) call = name;
    else if (token === "{") {
      if (around.length < 40) around.push(next);
      next = "";
    } else if (token === "}") around.pop();
    else if (token === ";") next = call = "";
    else if (quote) {
      if (call === "prefix" || (call === "group" && last === "prefix")) {
        next = `${next}/${text}`;
        call = "";
      } else if (/^(get|post|put|patch|delete|any)$/.test(call) || (call === "match" && !/^(get|post|put|patch|delete|head|options)$/i.test(text))) {
        takes.push({ parts: [...around, next, text], method: /any|match/.test(call) ? "" : call });
        call = "";
      } else if (/^(api)?[rR]esources?$/.test(call)) {
        takes.push({ parts: [...around, next, text.replaceAll(".", "/*/"), "**"], method: "" }); // "posts.comments" is /posts/3/comments
        call = "";
      }
      last = text;
    }
  }
  return takes;
}

const PYTHON_IMPORT = /^[ \t]{0,20}from[ \t]{1,9}([.\w]{1,200})[ \t]{1,9}import[ \t]{1,9}(?:\(([^)]{0,2000})\)|([^\n(]{1,500}))/gm;
const PYTHON_ROUTER = /^[ \t]{0,20}(\w{1,60})[ \t]{0,9}(?::[^=\n]{1,60})?=[ \t]{0,9}(?:\w{1,40}\.)?(?:Blueprint|APIRouter|SimpleRouter|DefaultRouter|Flask|FastAPI)\(([^()]{0,400})/gm;
const PYTHON_TAKES = /^[ \t]{0,40}@([\w.]{1,80})\.(route|get|post|put|patch|delete|api_route)\(\s{0,40}(?:(?:path|rule)\s{0,9}=\s{0,9})?(["'])([^"'\n]{0,200})\3([^()]{0,300})/gm;
const PYTHON_PASSES = /\.(?:include_router|register_blueprint)\(\s{0,40}(\w{1,60})/g;
const PREFIX = /\bprefix\s{0,9}=\s{0,9}["']([^"'\n]{0,200})["']|\burl_prefix\s{0,9}=\s{0,9}["']([^"'\n]{0,200})["']/;
const DJANGO = /\b(?:path|re_path|url)\(\s{0,40}r?(["'])([^"'\n]{0,200})\1\s{0,40},\s{0,40}(?:include\(\s{0,40}\(?\s{0,40}(?:["']([\w.]{1,200})["']|(\w{1,60})\.urls\b|(\w{1,60})))?/g;
const DJANGO_REGISTERS = /\b(\w{1,60})\.register\(\s{0,40}(?:prefix\s{0,9}=\s{0,9})?r?(["'])([^"'\n]{0,200})\2/g;

/** "^orders/(?P<id>\d+)/$" is "orders/*". */
const withoutPattern = (address: string) => address.replace(/\(\?P<\w{1,60}>[^()]{0,100}\)|\([^()]{0,100}\)/g, "*").replace(/[\^$\\?]/g, "");

/** Flask and FastAPI: @app.get("/orders/{id}"), in routers that another file puts behind a start. Django has a list in "urls.py". */
function inPython(content: string): Omit<Said, "home"> {
  const takes: Taken[] = [], passes: Said["passes"] = [], behind = new Set<string>();
  const isDjango = /\burlpatterns\b/.test(content) || (content.includes("rest_framework") && content.includes(".register("));
  if (!isDjango && !/\.(?:route|get|post|put|patch|delete|api_route|include_router|register_blueprint)\(|\b(?:Blueprint|APIRouter)\(/.test(content)) return { takes, passes, behind: [] };

  const imports = new Map<string, string>(), starts = new Map<string, string>();
  for (const [, from, inside, line] of content.matchAll(PYTHON_IMPORT)) {
    for (const one of (inside ?? line).split(",")) {
      const [name, as] = one.trim().split(/\s+as\s+/);
      if (/^\w+$/.test(name)) imports.set(as ?? name, `${from}${from.endsWith(".") ? "" : "."}${name}`);
    }
  }
  const prefixIn = (code: string) => {
    const [, one, other] = PREFIX.exec(code) ?? [];
    return one ?? other ?? "";
  };
  for (const [, name, said] of content.matchAll(PYTHON_ROUTER)) starts.set(name, prefixIn(said));

  if (isDjango) {
    for (const [, , address, said, router, name] of content.matchAll(DJANGO)) {
      const spec = said ?? imports.get(name);
      if (spec) passes.push({ start: withoutPattern(address), spec });
      else if (router) starts.set(router, withoutPattern(address));
      else if (!name) takes.push({ parts: [withoutPattern(address)], method: "" });
    }
    for (const [, name, , address] of content.matchAll(DJANGO_REGISTERS)) takes.push({ parts: [starts.get(name) ?? "", withoutPattern(address), "**"], method: "" });
    return { takes, passes, behind: [] };
  }
  const calls = [...content.matchAll(PYTHON_PASSES)];
  calls.forEach((call, i) => {
    const start = prefixIn(content.slice(call.index, Math.min(call.index + 400, calls[i + 1]?.index ?? Infinity))), spec = imports.get(call[1]);
    if (spec) passes.push({ start, spec });
    else starts.set(call[1], `${start}/${starts.get(call[1]) ?? ""}`);
  });
  for (const [, name, verb, , address, rest] of content.matchAll(PYTHON_TAKES)) {
    const only = /\bmethods\s*=\s*[[({]\s*["'](\w+)["']\s*,?\s*[\])}]/.exec(rest)?.[1].toLowerCase();
    if (address && !address.startsWith("/")) continue; // @mock.patch("shop.pay")
    const from = starts.has(name) ? undefined : imports.get(name);
    if (from) behind.add(from);
    takes.push({ parts: [starts.get(name) ?? "", address], method: /route$/.test(verb) ? (only ?? "") : verb });
  }
  return { takes, passes, behind: [...behind], routers: starts };
}
