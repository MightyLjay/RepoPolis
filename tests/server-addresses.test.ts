// Servers in Java, Python, PHP, C# and Go: which addresses they take, and which of their files answers a page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch } from "../lib/local-answer.ts";
import { partsOf } from "../lib/requests.ts";
import { addressesTaken } from "../lib/server-addresses.ts";
import { mapOf, quickest } from "./helpers.ts";

/** The files that a page asks for something, when this is the server. */
async function askedBy(page: string, server: Record<string, string>, name = "client/src/page.js") {
  const { edges } = await mapOf({ ...server, [name]: page });
  return edges.filter((e) => e.asks && e.from === name).map((e) => e.to).sort();
}
/** All addresses in a file, as "get orders/*". */
const taken = (language: string, content: string) => (addressesTaken(language, content, "file")?.takes ?? []).map(({ parts, method }) => `${method} ${partsOf(parts.join("/")).join("/")}`.trim());

const JAVA = "server/src/main/java/com/shop/";
const spring = (name: string, start: string, body: string) => `package com.shop;\n\nimport org.springframework.web.bind.annotation.*;\n\n/** Everything about ${name}, for the class of the shop. */\n@RestController\n@RequestMapping("${start}")\npublic class ${name}Controller {\n${body}\n}\n`;

test("a page is connected to a server made with Spring", async () => {
  const server = {
    [`${JAVA}AuthController.java`]: spring("Auth", "/api/auth", '  @PostMapping("/signin")\n  public Token signin(@RequestBody Login login) { return null; }'),
    [`${JAVA}OrderController.java`]: spring("Order", "/api/orders", '  @GetMapping\n  public List<Order> all() { return null; }\n\n  @GetMapping(value = "/{id}", produces = "application/json")\n  public Order one(@PathVariable Long id) { return null; }'),
  };
  const page = 'import { API } from "./constants";\nexport const signin = (data) => request({ url: API + "/auth/signin", method: "POST" });\n';
  assert.deepEqual(await askedBy(page, server), [`${JAVA}AuthController.java`]);
  assert.deepEqual(await askedBy("axios.get(`http://localhost:8080/api/orders/${id}`)", server), [`${JAVA}OrderController.java`]);
  assert.deepEqual(await askedBy('axios.delete("/api/auth/signin")', server), [], "it only takes this address to add something");
  // The login of the browser and of the server are in one drawing now.
  const map = await mapOf({ ...server, "client/src/Login.js": 'export const Login = () => fetch("/api/auth/signin");\n', [`${JAVA}LoginRequest.java`]: "package com.shop;\n\npublic class LoginRequest {}\n" });
  assert.ok(answerBySearch(map, "How does login work?").diagram?.arrows.some((a) => a.label === "asks" && a.from === "client/src/Login.js" && a.to.endsWith("AuthController.java")));

  // Often the page leaves the asking to a file with a name that fits no question. The answer shows that one too.
  const through = async (name: string) => answerBySearch(await mapOf({ ...server, "client/src/Login.js": `import { ${name} } from "./APIUtils";\nexport const Login = () => ${name}();\n`, "client/src/APIUtils.js": `export const ${name} = () => fetch("/api/auth/signin");\n` }), "How does login work?");
  const { text } = await through("send");
  assert.match(text, /^2 files match your question by name, and APIUtils\.js connects the page with the server\. /);
  // It says the same about a file with a function that does fit, and that's more than the word that led to it.
  assert.match((await through("signin")).text, /^3 files match your question by name\. /);
  for (const { stops } of [await through("send"), await through("signin")]) {
    assert.deepEqual(stops.map((s) => s.title), ["Login.js", "APIUtils.js", "AuthController.java"]);
    assert.match(stops[1].caption, /^Login\.js uses it to ask the server, and AuthController\.java answers\. /);
  }

  assert.deepEqual(taken("java", server[`${JAVA}OrderController.java`]), ["get orders", "get orders/*"]);
  assert.deepEqual(taken("kotlin", '@RestController\n@RequestMapping("/orders")\nclass OrderController {\n  @RequestMapping(value = ["/new", "/add"], method = [RequestMethod.POST])\n  fun add() {}\n  // @GetMapping("/old")\n}\n'), ["post orders/new", "post orders/add"]);
  assert.deepEqual(taken("java", '@Path("/orders")\npublic class Orders {\n  @GET\n  @Path("/{id}")\n  public Order one() { return null; }\n}\n'), ["orders/*", "orders"]);
  assert.deepEqual(taken("java", 'public class Cache {\n  void put() { map.get("/orders"); }\n}\n'), []);
  // A form on a page of Spring's own.
  assert.deepEqual(await askedBy('<form th:action="@{/api/orders/{id}(id=${order.id})}" method="get"><button>Show</button></form>\n', { [`${JAVA}OrderController.java`]: server[`${JAVA}OrderController.java`] }, "server/src/main/resources/templates/order.html"), [`${JAVA}OrderController.java`]);
});

test("a page is connected to a server made with Flask or FastAPI", async () => {
  // The router is made in one file, filled in another, and put behind "/auth" in a third.
  const flask = {
    "app/__init__.py": "from flask import Flask\n\ndef create_app():\n    app = Flask(__name__)\n    from app.auth import bp as auth_bp\n    app.register_blueprint(auth_bp, url_prefix='/auth')\n    return app\n",
    "app/auth/__init__.py": "from flask import Blueprint\n\nbp = Blueprint('auth', __name__)\n\nfrom app.auth import routes\n",
    "app/auth/routes.py": "from app.auth import bp\n\n@bp.route('/login', methods=['GET', 'POST'])\ndef login():\n    return 'ok'\n\n# @bp.route('/old')\n",
  };
  assert.deepEqual(await askedBy('fetch("/auth/login", { method: "POST" })', flask), ["app/auth/routes.py"]);
  assert.deepEqual(await askedBy('fetch("/auth/old")', flask), []);
  assert.deepEqual(await askedBy('<form action="/auth/login" method="post"><input name="email"></form>\n', flask, "app/templates/login.html"), ["app/auth/routes.py"]);

  const fastapi = {
    "backend/main.py": 'from fastapi import FastAPI\nfrom routers import orders, users\n\napp = FastAPI()\napp.include_router(orders.router, prefix="/api/v1")\napp.include_router(users.router, tags=["users"], prefix="/api/v1/users")\n',
    "backend/routers/orders.py": 'from fastapi import APIRouter\n\nrouter = APIRouter(prefix="/orders", tags=["orders"])\n\n@router.get("/{order_id}")\nasync def one(order_id: int):\n    return {}\n',
    "backend/routers/users.py": 'from fastapi import APIRouter\n\nrouter = APIRouter()\n\n@router.post(\n    "/login",\n    response_model=str,\n)\nasync def login():\n    return ""\n',
  };
  assert.deepEqual(await askedBy("fetch(`${API}/orders/${id}`)", fastapi), ["backend/routers/orders.py"]);
  assert.deepEqual(await askedBy('axios.post("http://localhost:8000/api/v1/users/login")', fastapi), ["backend/routers/users.py"]);
  // A decorator that only looks like it.
  assert.deepEqual(taken("python", '@mock.patch("shop.pay")\ndef test_pay():\n    pass\n'), []);
});

test("a page is connected to a server made with Django", async () => {
  const django = {
    "shop/shop/urls.py": "from django.urls import include, path\n\nurlpatterns = [\n    path('', include('frontend.urls')),\n    path('api/', include('orders.urls')),\n]\n",
    "shop/frontend/urls.py": "from django.urls import path\nfrom . import views\n\nurlpatterns = [path('welcome', views.index)]\n",
    "shop/frontend/views.py": "def index(request):\n    return None\n",
    "shop/orders/urls.py": "from django.urls import path, re_path, include\nfrom rest_framework.routers import DefaultRouter\nfrom .api import OrderViewSet, pay\n\nrouter = DefaultRouter()\nrouter.register(r'orders', OrderViewSet)\n\nurlpatterns = [\n    path('', include(router.urls)),\n    re_path(r'^pay/(?P<order_id>\\d+)/$', pay),\n]\n",
    "shop/orders/api.py": "class OrderViewSet:\n    pass\n\ndef pay(request, order_id):\n    pass\n",
  };
  // The site stands in a folder of the server that has addresses too. Both belong to the same program.
  const page = "shop/frontend/src/actions/orders.js";
  assert.deepEqual(await askedBy('axios.get("/api/orders/")', django, page), ["shop/orders/urls.py"]);
  assert.deepEqual(await askedBy("axios.delete(`/api/orders/${id}/`)", django, page), ["shop/orders/urls.py"]);
  assert.deepEqual(await askedBy("axios.post(`/api/pay/${id}/`)", django, page), ["shop/orders/urls.py"]);
  assert.deepEqual(await askedBy('axios.get("/api/users/")', django, page), []);
});

test("a page is connected to a server made with Laravel or Symfony", async () => {
  const routes = `<?php

use App\\Http\\Controllers\\OrderController;

Route::prefix('v1')->middleware(['auth:sanctum', 'verified'])->group(function () {
    Route::get('/ping', function () { return 'pong'; });
    Route::apiResource('posts.comments', CommentController::class)->only(['index']);
    Route::group(['prefix' => 'shop', 'middleware' => 'web'], function () {
        Route::post('orders/{order}/pay', [OrderController::class, 'pay'])->name('orders.pay');
    });
    Route::match(['get', 'post'], '/search', SearchController::class);
});
// Route::get('/old', OldController::class);
Route::get('/last', LastController::class);
`;
  assert.deepEqual(taken("php", routes), ["get ping", "posts/*/comments/**", "post shop/orders/*/pay", "search", "get last"]);
  assert.deepEqual(await askedBy("axios.post(`/api/v1/shop/orders/${id}/pay`)", { "routes/api.php": routes }, "resources/js/orders.js"), ["routes/api.php"]);
  assert.deepEqual(taken("php", "<?php\n#[Route('/blog', name: 'blog_')]\nclass BlogController extends AbstractController\n{\n    #[Route('/posts/{slug}', methods: ['GET'])]\n    public function show() {}\n}\n"), ["blog/posts/*"]);
  assert.deepEqual(taken("php", "<?php\n/**\n * @Route(\"/blog\")\n */\nclass BlogController\n{\n    /**\n     * @Route(\"/new\", name=\"new\")\n     */\n    public function new() {}\n}\n"), ["blog/new"]);
});

test("a page is connected to a server made with ASP.NET", async () => {
  const users = 'using Microsoft.AspNetCore.Mvc;\n\nnamespace Shop.Controllers;\n\n[ApiController]\n[Route("api/[controller]")]\npublic class UsersController : ControllerBase\n{\n    [HttpPost("login")]\n    public IActionResult Login() => Ok();\n\n    [HttpGet, Authorize]\n    public IActionResult All() => Ok();\n\n    [HttpDelete("/api/people/{id}")]\n    public IActionResult Remove(int id) => Ok();\n}\n';
  assert.deepEqual(taken("c_sharp", users), ["post users/login", "get users", "delete people/*"]);
  assert.deepEqual(await askedBy('this.http.post<Session>("/api/users/login", data)', { "Shop/Controllers/UsersController.cs": users }, "Shop/ClientApp/src/app/user.service.ts"), ["Shop/Controllers/UsersController.cs"]);
  assert.deepEqual(taken("c_sharp", 'var app = builder.Build();\nvar orders = app.MapGroup("/orders");\norders.MapGet("/{id}", (int id) => id);\napp.MapPost("/login", () => "ok");\n'), ["get orders/*", "post login"]);
});

test("a type only says what an address looks like", async () => {
  const server = { "app.py": "from flask import Flask\napp = Flask(__name__)\n\n@app.get('/api/items')\ndef items():\n    return []\n" };
  assert.deepEqual(await askedBy("export type Items = {\n  url: '/api/items';\n};\n", server, "client/types.ts"), []);
  assert.deepEqual(await askedBy("export const items = () => client.get({\n  url: '/api/items',\n});\n", server, "client/items.ts"), ["app.py"]);
});

test("a page is connected to a server in Go", async () => {
  const go = (body: string, web = "github.com/gin-gonic/gin") => `package web\n\nimport (\n\t"${web}"\n)\n\n${body}\n`;
  const server = {
    "server/go.mod": "module shop\n\ngo 1.22\n",
    "server/web/orders.go": go('func Orders(r *gin.Engine) {\n\tapi := r.Group("/api/v1")\n\torders := api.Group("/orders")\n\torders.GET("/:id", getOrder)\n\torders.POST("", addOrder)\n}'),
    "server/web/login.go": go('func Login() {\n\thttp.HandleFunc("POST /login", login)\n}', "net/http"),
    "server/web/parts.go": go('func Parts(group *gin.RouterGroup) {\n\tgroup.GET("/newest", newest)\n}'),
  };
  assert.deepEqual(await askedBy("axios.get(`/api/v1/orders/${id}`)", server), ["server/web/orders.go"]);
  assert.deepEqual(await askedBy('axios.post("/api/login")', server), ["server/web/login.go"]);
  assert.deepEqual(await askedBy('axios.get("/api/login")', server), [], "it only takes this address to log someone in");
  // Another file knows what these addresses start with, so nobody can tell whose "/newest" it is.
  assert.deepEqual(await askedBy('axios.get("/newest")', server), []);

  const body = (code: string) => `"net/http"\n"github.com/gorilla/mux"\n${code}`;
  assert.deepEqual(taken("go", body('r.HandleFunc("/orders/{id}", show).Methods("GET")\nr.Handle("DELETE", "/orders", drop)')), ["orders/*", "delete orders"]);
  assert.deepEqual(taken("go", body('client.Get("/orders", &all)\nhttp.Post("https://example.com/orders", "text/plain", nil)\n// r.GET("/old", old)')), [], "asking another server isn't answering");
  assert.deepEqual(taken("go", 'r.GET("/orders", all)'), [], "nothing here says that it's on the web");
  assert.deepEqual(taken("go", '"github.com/go-chi/chi/v5"\nr.Route("/orders", func(r chi.Router) {\n\tr.Get("/newest", newest)\n})'), ["get **"]);
});

test("hostile files don't slow it down", () => {
  const pieces: Record<string, string[]> = {
    java: ["@GetMapping(", '@RequestMapping("/a", ', "@RestController class ", "name = {", 'name = "'],
    c_sharp: [": Endpoint ", "Get(a.b", "    ", "[Route(", "[HttpGet, ", "class AController ", "a = b.MapGroup(", 'a.MapGet("'],
    php: ["Route::get('", "Route::prefix('a')->group(function () { ", "{", "->", "'\\'", "class AController #[Route("],
    go: ['"net/http" ', "a := a.Group(", 'a := a.Group("/a")', 'a.GET("/a', 'a.Handle("GET", ', 'a.Get("/a", ', "a *gin.", "a ", "a.a."],
    python: ['"""', "'''", "@a.get(", "from a import (", "from a import b, ", "a = Blueprint(", "app.include_router(a, ", "@app.route('/a', methods=[", "urlpatterns path('a', include(", "urlpatterns path('(?P<", "@a.a.a."],
  };
  for (const [language, all] of Object.entries(pieces)) for (const piece of all) for (const line of ["", "\n"]) {
    const text = `@RestController Route:: class XController .route(\n${(piece + line).repeat(Math.ceil(120_000 / piece.length))}`;
    const time = quickest(300, () => () => addressesTaken(language, text, "file"));
    assert.ok(time < 300, `${Math.round(time)} ms for ${language} ${JSON.stringify(piece)}`);
  }
});
