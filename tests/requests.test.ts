// Which file of the server answers when a page asks for an address.
import assert from "node:assert/strict";
import { test } from "node:test";
import { legendKey } from "../lib/city/legend.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { partsOf, Requests } from "../lib/requests.ts";
import { Resolver } from "../lib/resolve.ts";
import { diagramOf } from "../lib/tour.ts";
import { howUsed, howUsedShort, usageOf } from "../lib/usage.ts";
import { mapOf, quickest } from "./helpers.ts";

/** The roads that stand for a request, as "from → to". */
async function requestsIn(project: Record<string, string>) {
  const { edges } = await mapOf(project);
  return edges.filter((e) => e.asks).map((e) => `${e.from} → ${e.to}`).sort();
}
/** Where the requests of one page lead, when this is the server. */
const askedBy = async (page: string, server: Record<string, string>, name = "frontend/src/page.js") => (await requestsIn({ ...server, [name]: page })).map((road) => road.split(" → ")[1]);

const router = (routes: string) => `const express = require("express");\nconst router = express.Router();\n${routes}\nmodule.exports = router;\n`;
/** A shop as students make it: a site in React, and a server in Express that never mention each other. */
const SHOP = {
  "backend/server.js": `import express from "express";
import orderRoutes from "./routes/orderRoutes.js";
import userRoutes from "./routes/userRoutes.js";
const app = express();
app.use(express.json());
app.use("/api/orders", orderRoutes);
app.use('/api/users', userRoutes);
app.get("/api/config/paypal", (req, res) => res.send(process.env.PAYPAL));
app.listen(5000);
`,
  "backend/routes/orderRoutes.js": `import express from "express";
const router = express.Router();
router.route("/").post(protect, addOrder).get(protect, getOrders);
router.route("/:id/pay").put(protect, payOrder);
export default router;
`,
  "backend/routes/userRoutes.js": `import express from "express";
const router = express.Router();
router.post("/login", authUser);
router.get("/:id", getUser);
export default router;
`,
};

test("a page is connected to the code of the server that answers it", async () => {
  const project = {
    ...SHOP,
    "frontend/src/actions/orderActions.js": "export const pay = (id) => axios.put(`/api/orders/${id}/pay`, {});\n",
    "frontend/src/actions/userActions.js": 'export const login = () => axios.post("/api/users/login", {});\n',
    "frontend/src/screens/OrderScreen.js": 'const load = async () => { const { data } = await axios.get("/api/config/paypal"); };\n',
  };
  assert.deepEqual(await requestsIn(project), [
    "frontend/src/actions/orderActions.js → backend/routes/orderRoutes.js",
    "frontend/src/actions/userActions.js → backend/routes/userRoutes.js",
    "frontend/src/screens/OrderScreen.js → backend/server.js",
  ]);

  // It's told apart from a use and from a link to a page, and marked as an estimate.
  const map = await mapOf(project), road = map.edges.find((e) => e.asks)!;
  assert.deepEqual([road.type, road.estimated], ["link", true]);
  assert.equal(legendKey(map).links, "asks the server");
  const usage = usageOf(map).get("backend/routes/orderRoutes.js");
  assert.equal(howUsed(usage), "1 other file uses it, and 1 asks it for something.");
  assert.equal(howUsedShort(usage), "used by 1 file, asked by 1");
  assert.equal(howUsed({ uses: 3, links: 2, asks: 1 }), "3 other files use it, 2 link to it, and 1 asks it for something.");
  assert.equal(howUsed({ uses: 0, links: 0, asks: 2 }), "2 other files ask it for something.");
  const stops = ["frontend/src/actions/userActions.js", "backend/routes/userRoutes.js"].map((path) => ({ path, title: "", caption: "" }));
  assert.deepEqual(diagramOf(stops, map)?.arrows.map((a) => a.label), ["asks"]);

  // Nobody uses the server because of that: it's no wider, and it's still where the program starts.
  const server = map.files.find((f) => f.path === "backend/server.js")!;
  assert.equal(server.importedBy, 0);
  assert.match(purposesOf(map).get(server.path)!.text, /^Where the program starts\./);
  // An answer goes the way of the request: first the page, then the server.
  assert.deepEqual(answerBySearch(map, "Where are the users?").stops.map((s) => s.path), stops.map((s) => s.path));
  assert.deepEqual(highlightsTour(map).stops.map((s) => s.path), highlightsTour({ ...map, edges: map.edges.filter((e) => !e.asks) }).stops.map((s) => s.path));
});

test("a file that only says what data looks like, or only holds addresses, isn't said to do any work", async () => {
  const java = "server/src/main/java/com/shop/", client = 'import { login } from "./api";\nexport const Login = () => login();\n';
  const server = {
    [`${java}TokenController.java`]: 'package com.shop;\n\nimport org.springframework.web.bind.annotation.*;\n\n@RestController\n@RequestMapping("/api")\npublic class TokenController {\n  @PostMapping("/login")\n  public String token(@RequestBody LoginVM who) { return ""; }\n}\n',
    [`${java}LoginVM.java`]: "package com.shop;\n\npublic class LoginVM {\n  private String name;\n  public String getName() { return name; }\n  public void setName(String name) { this.name = name; }\n}\n",
  };
  const asked = answerBySearch(await mapOf({ ...server, "client/src/Login.js": client, "client/src/api.js": 'export const login = () => axios.post("/api/login", {});\n' }), "How does login work?");
  assert.ok(asked.stops.some((s) => s.title === "LoginVM.java"));
  for (const { title, caption } of asked.stops) assert.doesNotMatch(caption, /LoginVM\.java does the work/, title);

  // "pages: { signIn: … }" in "login.config.js" tells others where to ask.
  const answerWith = async (name: string) => answerBySearch(await mapOf({
    "server/login.js": 'import express from "express";\nconst app = express();\nfunction login(req, res) {\n  res.json({});\n}\napp.post("/api/users/login", login);\n',
    "web/LoginPage.js": `import { login } from "./${name}";\nexport const LoginPage = () => login;\n`,
    [`web/${name}.js`]: 'export const login = { page: "/api/users/login" };\n',
  }), "How does login work?").stops.map((s) => s.caption).filter((caption) => /uses it to ask the server/.test(caption)).length;
  assert.deepEqual([await answerWith("login.config"), await answerWith("loginApi")], [0, 1]);
});

test("an answer shows the file between a page and the code that does the work", async () => {
  const project = {
    "backend/server.js": SHOP["backend/server.js"],
    "backend/routes/orderRoutes.js": 'import express from "express";\nimport { addOrder } from "../controllers/orderController.js";\nconst router = express.Router();\nrouter.route("/").post(addOrder);\nexport default router;\n',
    "backend/routes/userRoutes.js": 'import express from "express";\nimport { authUser } from "../controllers/userController.js";\nimport { protect } from "../middleware/loginMiddleware.js";\nconst router = express.Router();\nrouter.post("/login", authUser);\nrouter.get("/me", protect, authUser);\nexport default router;\n',
    "backend/controllers/userController.js": 'import { loginToken } from "../utils/loginToken.js";\nexport const authUser = (req, res) => res.json({ login: loginToken(req.body) });\nexport const loginUser = authUser;\n',
    "backend/controllers/orderController.js": "export const addOrder = (req, res) => res.json({});\n",
    "backend/middleware/loginMiddleware.js": "export const protect = (req, res, next) => next();\n",
    "backend/utils/loginToken.js": "export const loginToken = (user) => String(user);\n",
    "frontend/src/screens/LoginScreen.js": 'import { login } from "../actions/userActions";\nexport const LoginScreen = () => <button onClick={login}>Log in</button>;\n',
    "frontend/src/actions/userActions.js": 'export const login = () => axios.post("/api/users/login", {});\nexport const list = () => axios.get("/api/orders");\n',
  };
  const map = await mapOf(project), answer = answerBySearch(map, "How does login work?");
  assert.deepEqual(answer.stops.slice(0, 4).map((s) => s.title), ["LoginScreen.js", "userActions.js", "userRoutes.js", "userController.js"]);
  const { caption } = answer.stops[2];
  assert.match(caption, /^userActions\.js asks the server here, and userController\.js does the work\. /);
  assert.match(answer.text, new RegExp(`^${answer.stops.length - 1} files match your question by name, and userRoutes\\.js connects the page with the server\\. `));
  // The drawing is in one piece now.
  const arrows = answer.diagram!.arrows.map((a) => `${a.from.split("/").at(-1)} ${a.label} ${a.to.split("/").at(-1)}`);
  for (const arrow of ["LoginScreen.js uses userActions.js", "userActions.js asks userRoutes.js", "userRoutes.js uses userController.js"]) assert.ok(arrows.includes(arrow), arrow);

  // Nothing is added when a page and the server are connected already, or when the question names a file.
  assert.doesNotMatch(answerBySearch(map, "Where are the users?").text, /connects/);
  assert.doesNotMatch(answerBySearch(map, "What does userActions.js do?").text, /connects/);
  // Nor when every part of the server leads to the same file.
  const { edges } = map, shared = { ...map, edges: [...edges, { from: "backend/routes/orderRoutes.js", to: "backend/controllers/userController.js", kind: "file" as const, type: "import" as const, estimated: false }, { from: "backend/routes/orderRoutes.js", to: "backend/middleware/loginMiddleware.js", kind: "file" as const, type: "import" as const, estimated: false }] };
  assert.doesNotMatch(answerBySearch(shared, "How does login work?").text, /connects/);
});

test("an address is understood in all the ways people write it", async () => {
  const users = ["backend/routes/userRoutes.js"];
  for (const page of [
    'fetch("http://localhost:5000/api/users/login", { method: "POST" })',
    "fetch(`${process.env.REACT_APP_API}/users/login`, { method: 'POST' })",
    'const API = "http://localhost:5000/api";\nfetch(API + "/users/login")',
    'const USERS_URL = "/api/users";\nexport const slice = api.injectEndpoints({ endpoints: (b) => ({ login: b.mutation({ query: (data) => ({ url: `${USERS_URL}/login`, method: "POST" }) }) }) })',
    'axios({ method: "post", url: "/api/users/login" })',
    'apiFetch<Session>("/users/login", { method: "POST" })',
    'const { data } = useSWR("/api/users/7?full=1", fetcher)',
    '$.ajax({ url: "/api/users/" + id })',
    "this.http.get<User>(`${environment.apiUrl}/users/${id}`)",
  ]) assert.deepEqual(await askedBy(page, SHOP), users, page);
  // The name can stand in a file of its own. That file asks for nothing yet.
  assert.deepEqual(await requestsIn({ ...SHOP, "frontend/src/constants.js": 'export const ORDERS_URL = "/api/orders";\n', "frontend/src/slice.js": 'import { ORDERS_URL } from "./constants";\nexport const load = () => fetch(ORDERS_URL);\n' }), ["frontend/src/slice.js → backend/routes/orderRoutes.js"]);

  assert.deepEqual(partsOf("/api/v1/Orders/:id/pay?x=1"), ["orders", "*", "pay"]);
  assert.deepEqual(partsOf("orders${query}/photo-${id}/[...rest]"), ["orders", "*", "**"]);
});

test("only a request counts, and only for an address that the server knows", async () => {
  for (const page of [
    'navigate("/users/login")', // another page of the site
    'res.redirect("/api/users/login")',
    'if (url.startsWith("/api/users/login")) next()',
    'router.push("/users/login")',
    '<Link to="/users/login">Log in</Link>',
    'fetch("https://api.github.com/users/login")', // someone else's server
    '// fetch("/api/users/login")', // turned off
    'fetch("/api/articles")',
    'axios.delete("/api/users/login")', // it only takes this address to add something
    "fetch(url)",
    'const texts = { "/api/users/login": "Log in" }',
  ]) assert.deepEqual(await askedBy(page, SHOP), [], page);
  // A test of the server isn't a page that asks it, and neither is the server itself.
  assert.deepEqual(await askedBy('request(app).post("/api/users/login")', SHOP, "backend/tests/user.test.js"), []);
  assert.deepEqual(await requestsIn(SHOP), []);
  // Without a server there's nobody to answer.
  assert.deepEqual(await askedBy('fetch("/api/users/login")', { "frontend/src/users.js": 'cache.get("/users/login");\n' }), []);
});

test("other ways to make a server are read too", async () => {
  const asks = (address: string, file: string, text: string, more: Record<string, string> = {}) => askedBy(`fetch("${address}")`, { [file]: text, ...more }, "web/page.js");
  assert.deepEqual(await asks("/api/orders/3", "app.js", 'const express = require("express");\nconst app = express();\napp.use("/api", require("./routes"));\n', {
    "routes/index.js": router('router.use("/orders", require("./orders"));'),
    "routes/orders.js": router('router.get("/:id", show);'),
  }), ["routes/orders.js"]);
  assert.deepEqual(await asks("/v1/auth/login", "src/routes/index.js", `${router("")}const authRoute = require("./auth.route");\nconst all = [{ path: "/auth", route: authRoute }];\nall.forEach((r) => router.use(r.path, r.route));\n`, {
    "src/routes/auth.route.js": router('router.post("/login", login);'),
  }), ["src/routes/auth.route.js"]);
  assert.deepEqual(await asks("/orders/3", "src/orders/orders.controller.ts", '@Controller("orders")\nexport class OrdersController {\n  @Get(":id")\n  find() {}\n}\n'), ["src/orders/orders.controller.ts"]);
  assert.deepEqual(await asks("/api/orders", "src/index.ts", 'import { Hono } from "hono";\nimport { orders } from "./orders";\nconst app = new Hono();\napp.route("/api/orders", orders);\n', {
    "src/orders.ts": 'import { Hono } from "hono";\nexport const orders = new Hono();\norders.get("/", (c) => c.json([]));\n',
  }), ["src/orders.ts"]);
  assert.deepEqual(await asks("/api/orders/3", "src/orders.js", 'const Router = require("koa-router");\nconst router = new Router({ prefix: "/api/orders" });\nrouter.get("/:id", show);\nmodule.exports = router;\n'), ["src/orders.js"]);
  assert.deepEqual(await asks("/api/orders", "server.js", 'const fastify = require("fastify")();\nfastify.register(require("./orders"), { prefix: "/api/orders" });\n', {
    "orders.js": 'module.exports = async function (fastify) {\n  fastify.get("/", async () => []);\n};\n',
  }), ["orders.js"]);
});

test("files that answer because of where they are: Next.js, Nuxt and SvelteKit", async () => {
  const get = "export async function GET() { return Response.json([]); }\n";
  assert.deepEqual(await askedBy("fetch(`/api/posts/${id}`)", { "app/api/posts/[postId]/route.ts": get, "app/api/posts/route.ts": get }, "components/editor.tsx"), ["app/api/posts/[postId]/route.ts"]);
  assert.deepEqual(await askedBy('useSWR("/api/data", fetcher)', { "pages/api/data.js": "export default (req, res) => res.json([]);\n" }, "pages/index.js"), ["pages/api/data.js"]);
  assert.deepEqual(await askedBy('<script setup>\nconst { data } = await useFetch("/api/orders", { method: "POST" })\n</script>\n<template><p>{{ data }}</p></template>\n', { "server/api/orders.post.ts": "export default defineEventHandler(() => []);\n" }, "pages/orders.vue"), ["server/api/orders.post.ts"]);
  assert.deepEqual(await askedBy('<script>\n  const load = () => fetch("/api/todos");\n</script>\n<button on:click={load}>Load</button>\n', { "src/routes/api/todos/+server.ts": get }, "src/routes/+page.svelte"), ["src/routes/api/todos/+server.ts"]);
});

test("a form of a page is a request as well", async () => {
  const server = { "app.js": 'const express = require("express");\nconst app = express();\napp.use("/campgrounds", require("./routes/campgrounds"));\n', "routes/campgrounds.js": router('router.put("/:id", update);') };
  assert.deepEqual(await askedBy('<h1>Edit</h1>\n<form action="/campgrounds/<%= camp._id %>?_method=PUT" method="POST"><input name="title"></form>\n', server, "views/edit.ejs"), ["routes/campgrounds.js"]);
});

test("a page asks the server of its own program, not one next to it", async () => {
  const lesson = (n: number, routes: string) => ({ [`lesson-${n}/app.js`]: `const express = require("express");\nconst app = express();\n${routes}\napp.listen(3000);\n` });
  const course = { ...lesson(1, 'app.get("/api/tasks", all);'), ...lesson(2, 'app.get("/api/tasks", all);'), ...lesson(3, "") };
  assert.deepEqual(await askedBy('fetch("/api/tasks")', course, "lesson-2/public/tasks.js"), ["lesson-2/app.js"]);
  assert.deepEqual(await askedBy('fetch("/api/tasks")', course, "lesson-3/public/tasks.js"), [], "the server of lesson 3 doesn't know it");
  assert.deepEqual(await askedBy('fetch("/api/tasks")', course, "shared/tasks.js"), [], "it could be either of the two");
  // A site made with Next.js that has a few answers of its own can still have a separate server.
  const two = { "apps/web/app/api/auth/route.ts": "export const GET = () => {};\n", "apps/api/src/app.ts": 'import express from "express";\nconst app = express();\napp.get("/orders", all);\n' };
  assert.deepEqual(await askedBy('fetch("http://localhost:4000/orders")', two, "apps/web/lib/orders.ts"), ["apps/api/src/app.ts"]);
});

test("hostile files don't slow it down", () => {
  const read = (path: string, content: string, language = "javascript") => ({ source: { path, content, bytes: content.length }, language, refs: { imports: [], external: [] } }) as never;
  const texts = ["const a = ", "import { a, ", 'app.get("/a', "router . ", "fetch(<", "url: ", "x.use(", "a.", "`${", 'prefix: "/', "query: (", "@Controller({ ", "/* ", "[", "path: \"/a\", "].map((piece) => piece.repeat(Math.ceil(120_000 / piece.length)));
  for (const text of [...texts, `fetch(${" ".repeat(120_000)}`, "fetch(   ".repeat(13_000)]) {
    const time = quickest(400, () => () => {
      const files = [read("server.js", `const app = express();\napp.get("/api/a", b);\n${text}`), read("page.js", text)];
      const requests = new Requests(files, new Resolver([]));
      files.forEach((file) => requests.askedBy(file));
    });
    assert.ok(time < 400, `${Math.round(time)} ms for ${JSON.stringify(text.slice(0, 20))}`);
  }
});

test("an answer shows the browser and the server, also when no folder is called that", async () => {
  // Express keeps its server in "routes/" here, and Django would have it in "leads/".
  const page = (name: string, more = "") => `${more}import { login } from "../actions/auth";\nexport const ${name} = () => login();\n`;
  const site = {
    "server.js": 'const express = require("express");\nconst app = express();\napp.use("/api/auth", require("./routes/api/auth"));\napp.use("/api/posts", require("./routes/api/posts"));\napp.listen(5000);\n',
    "routes/api/auth.js": 'const router = require("express").Router();\nconst User = require("../../models/User");\nrouter.post("/", async (req, res) => res.json(await User.findOne()));\nmodule.exports = router;\n',
    "routes/api/posts.js": 'const router = require("express").Router();\nrouter.post("/", (req, res) => res.json({}));\nrouter.post("/comment/:id", (req, res) => res.json({}));\nmodule.exports = router;\n',
    "models/User.js": 'module.exports = require("mongoose").model("user", {});\n',
    "site/src/actions/auth.js": 'export const login = (data) => axios.post("/api/auth", data);\n',
    "site/src/actions/post.js": 'export const addPost = (data) => axios.post("/api/posts", data);\nexport const addComment = (id, data) => axios.post(`/api/posts/comment/${id}`, data);\n',
    "site/src/post/CommentForm.js": 'import { addComment } from "../actions/post";\nexport const CommentForm = () => addComment(1, {});\n',
    ...Object.fromEntries(["Login", "LoginForm", "LoginButton", "LoginPage", "LoginHeader", "LoginFooter"].map((name) => [`site/src/login/${name}.js`, page(name)])),
  };
  const map = await mapOf(site), shown = (question: string, on = map) => answerBySearch(on, question).stops.map((s) => s.path);
  assert.ok(shown("How does login work?").includes("routes/api/auth.js"), "the password is checked on the server");
  assert.ok(shown("How does login work?").some((p) => p.startsWith("site/src/login/")));
  assert.ok(!shown("Which login pages are there?").includes("routes/api/auth.js"), "this is about one side");
  // Nothing on the server is called "comment", but the pages about comments all ask the same file.
  const { stops, text } = answerBySearch(map, "How is a comment created?");
  assert.deepEqual(stops.map((s) => s.path), ["site/src/post/CommentForm.js", "site/src/actions/post.js", "routes/api/posts.js"]);
  assert.match(stops[2].caption, /^post\.js asks the server here\. /);
  assert.match(text, /^2 files match your question by name, and posts\.js answers on the server\. /);

  // In a collection of lessons, the server of one has nothing to do with the pages of another.
  const lesson = Object.fromEntries(Object.entries(site).map(([path, code]) => [`02-shop/${path}`, code.replaceAll("login", "order").replaceAll("Login", "Order")]));
  const alone = Object.fromEntries(["Login", "LoginForm", "LoginButton", "LoginPage", "LoginHeader", "LoginFooter"].map((name) => [`03-login/${name}.js`, `export const ${name} = () => null;\n`]));
  assert.deepEqual(shown("How does login work?", await mapOf({ ...lesson, ...alone })).filter((p) => p.startsWith("02-shop/")), []);
});

test("the side that's missing is about the same thing, not only about the same verb", async () => {
  const names = ["ProductCarousel", "ProductEdit", "ProductList", "ProductScreen", "ProductCard", "ProductPrice"];
  const map = await mapOf({
    "frontend/src/Loader.js": "export const Loader = () => null;\nexport const loadedLoader = () => null;\n",
    ...Object.fromEntries(names.map((name) => [`frontend/src/${name}.js`, `import { Loader } from "./Loader";\nexport const ${name} = () => Loader();\n`])),
    "backend/productController.js": "export const getProducts = () => [];\n",
    "backend/orderController.js": "export const loadedOrders = () => [];\n",
    "backend/db.js": "export const connect = () => null;\n",
  });
  const paths = answerBySearch(map, "How are products loaded?").stops.map((s) => s.path);
  assert.ok(paths.includes("backend/productController.js") && !paths.includes("backend/orderController.js"), paths.join());
});
