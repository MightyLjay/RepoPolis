// "How are requests handled?" leads to the code that answers them, in every kind of website.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answeringFiles } from "../lib/answering.ts";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest } from "./helpers.ts";

const asks = "How are requests handled?";
type Files = Parameters<typeof mapOf>[0];
const answer = async (files: Files, question = asks) => answerBySearch(await mapOf(files), question);
const names = async (files: Files, question = asks) => (await answer(files, question)).stops.map((s) => s.path.split("/").pop());

const express = {
  "src/main.ts": 'import express from "express";\nimport routes from "./routes/routes";\nexpress().use(routes).listen(3000);\n',
  "src/routes/routes.ts": 'import { Router } from "express";\nimport article from "./article/article.controller";\nexport default Router().use("/api", article);\n',
  "src/routes/article/article.controller.ts": 'import { Router } from "express";\nimport { find } from "./article.service";\nconst router = Router();\nrouter.get("/articles", (req, res) => res.json(find()));\nexport default router;\n',
  "src/routes/article/article.service.ts": 'import slugify from "slugify";\nexport const find = () => [slugify("Hello")];\n',
  "src/auth/user-request.d.ts": "declare namespace Express { interface Request { user?: string } }\n",
  "src/errors/bad-request.ts": "export class BadRequest extends Error {}\n",
};

test("a question about requests leads to the files that answer them, and each says what it does", async () => {
  const { stops, text } = await answer(express);
  assert.deepEqual(stops.map((s) => s.path), ["src/routes/routes.ts", "src/routes/article/article.controller.ts"]);
  assert.match(stops[0].caption, /^It says which address leads to which code\. It leads on to article\.controller\.ts\. /);
  assert.match(stops[1].caption, /^It answers requests to the server: article\. /, "and not twice");
  assert.equal(text, "2 files here have to do with answering requests. Each one comes before the files it uses.");
});

test("the same goes for servers in PHP, Java, C#, Python and Ruby", async () => {
  assert.deepEqual(await names({
    "routes/web.php": "<?php\nuse App\\Http\\Controllers\\PostController;\nRoute::get('/posts', [PostController::class, 'index']);\n",
    "app/Http/Controllers/PostController.php": "<?php\nnamespace App\\Http\\Controllers;\nclass PostController { public function index() { return []; } }\n",
    "app/Http/Middleware/PreventRequestsDuringMaintenance.php": "<?php\nnamespace App\\Http\\Middleware;\nclass PreventRequestsDuringMaintenance {}\n",
    "app/Http/Requests/PostRequest.php": "<?php\nnamespace App\\Http\\Requests;\nclass PostRequest { public function rules() { return []; } }\n",
  }), ["web.php", "PostController.php"]);
  assert.deepEqual(await names({
    "src/shop/CartServlet.java": "package shop;\nimport javax.servlet.http.HttpServlet;\npublic class CartServlet extends HttpServlet { void doGet() {} }\n",
    "src/shop/CartRequest.java": "package shop;\npublic class CartRequest { int id; }\n",
  }), ["CartServlet.java"]);
  assert.deepEqual(await names({
    "Shop/Controllers/CartController.cs": "using Microsoft.AspNetCore.Mvc;\npublic class CartController : Controller { public int Index() { return 1; } }\n",
    "Shop/Models/IReadOnlyRequest.cs": "public interface IReadOnlyRequest { }\n",
  }), ["CartController.cs"]);
  assert.deepEqual(await names({
    "shop/urls.py": "from django.urls import path\nfrom . import views\nurlpatterns = [path('', views.cart)]\n",
    "shop/views.py": "from django.shortcuts import render\ndef cart(request):\n    return render(request, 'cart.html')\n",
    "shop/refund_request.py": "class RefundRequest:\n    pass\n",
  }), ["urls.py", "views.py"]);
  assert.deepEqual(await names({
    "config/routes.rb": "Rails.application.routes.draw do\n  resources :carts\nend\n",
    "app/controllers/carts_controller.rb": "class CartsController\n  def index\n  end\nend\n",
    "app/models/invitation_request.rb": "class InvitationRequest\nend\n",
  }), ["routes.rb", "carts_controller.rb"]);
});

test("a server without a telling name is found by the page that asks it", async () => {
  const { stops, text } = await answer({
    "server/app.py": 'from flask import Flask\napp = Flask(__name__)\n\n@app.route("/api/items")\ndef items():\n    return []\n',
    "src/actions/items.js": 'export const load = () => fetch("/api/items").then((r) => r.json());\n',
    "src/routes.js": 'import { Route } from "react-router";\nexport const routes = [Route];\n',
  });
  assert.deepEqual(stops.map((s) => s.path), ["server/app.py"]);
  assert.match(stops[0].caption, /^It answers requests\. /);
  assert.equal(text, "One file here has to do with answering requests.");
});

test("code that takes addresses answers requests, whatever it's called", async () => {
  const java = (name: string, body: string, above = "") => `package io.shop.api;\n\nimport org.springframework.web.bind.annotation.*;\n\n${above}public class ${name} {\n${body}\n}\n`;
  const spring = {
    "src/main/java/io/shop/api/OrdersApi.java": java("OrdersApi", '  @GetMapping\n  public List<Order> getOrders() { return orders; }', '@RestController\n@RequestMapping(path = "/orders")\n'),
    "src/main/java/io/shop/api/OrderApi.java": java("OrderApi", "  @DeleteMapping\n  public Order deleteOrder() { return null; }", '@RestController\n@RequestMapping(path = "/orders/{id}")\n'),
    "src/main/java/io/shop/api/exception/InvalidRequestException.java": java("InvalidRequestException", "  public Errors getErrors() { return errors; }"),
    "src/main/java/io/shop/api/exception/CustomizeExceptionHandler.java": java("CustomizeExceptionHandler", "  @ExceptionHandler\n  public Object handleInvalidRequest() { return null; }", "@RestControllerAdvice\n"),
  };
  assert.deepEqual((await names(spring)).sort(), ["OrderApi.java", "OrdersApi.java"], "and not what goes wrong with a request");

  assert.deepEqual(await names({
    "app/main.go": 'package main\n\nimport (\n\t"shop/rest"\n\n\t"github.com/labstack/echo/v4"\n)\n\nfunc main() {\n\te := echo.New()\n\trest.NewOrderHandler(e)\n\te.Start(":80")\n}\n',
    "rest/order.go": 'package rest\n\nimport "github.com/labstack/echo/v4"\n\nfunc NewOrderHandler(e *echo.Echo) {\n\te.GET("/orders/:id", getOrder)\n}\n\nfunc getOrder(c echo.Context) error {\n\treturn nil\n}\n',
    "go.mod": "module shop\n\ngo 1.22\n",
  }), ["order.go"]);

  assert.deepEqual(await names({
    "src/Web/Orders/List.cs": "using FastEndpoints;\n\nnamespace Web.Orders;\n\npublic class List(IMediator mediator)\n  : EndpointWithoutRequest<OrderList>\n{\n  public override void Configure()\n  {\n    Get(OrderList.Route);\n  }\n}\n",
    "src/Web/Orders/Order.cs": "namespace Web.Orders;\n\npublic class Order\n{\n  public int Id { get; set; }\n}\n",
  }), ["List.cs"]);
  // And the list of all files calls it what it is.
  const map = await mapOf(spring);
  assert.equal(purposesOf(map).get("src/main/java/io/shop/api/OrdersApi.java")?.text, "Answers requests to the server: orders. It can get orders.");
});

test("an example in a description takes no addresses", async () => {
  const map = await mapOf({
    "src/flask/app.py": 'class App:\n    """The app.\n\n    Put this above a function::\n\n        @app.route("/orders")\n        def orders():\n            return []\n    """\n\n    def route(self, rule):\n        pass\n',
    "shop/orders.py": 'from flask import Flask\n\napp = Flask(__name__)\n\n\n@app.route("/orders")\ndef orders():\n    """All of them."""\n    return []\n',
  });
  assert.deepEqual(map.files.filter((f) => f.answers).map((f) => f.path), ["shop/orders.py"]);
});

test("only what's on a server answers requests", async () => {
  const map = await mapOf({
    "Assets/PlayerController.cs": "using UnityEngine;\npublic class PlayerController : MonoBehaviour { void Update() {} }\n",
    "src/routes/PrivateRoute.js": 'import { Route } from "react-router-dom";\nexport const PrivateRoute = () => Route;\n',
    "src/controllers/cart.js": 'angular.module("shop").controller("cart", []);\n',
    "src/handlers/constructor.js": "export const constructor = 1;\n",
    "src/resources/views/home.php": "<?php echo 1; ?>\n",
  });
  assert.deepEqual([...answeringFiles(map, () => false).keys()], []);
});

test("requests of another kind stay what they are", async () => {
  const files = { ...express, "src/help/help-requests.ts": "export const helpRequests = () => [];\n" };
  assert.equal((await names(files, "How does a help request reach the staff?"))[0], "help-requests.ts");
  // To wake up a card is a "request" too, for a board that reads them.
  const reader = await mapOf({ "src/card.cpp": "#include \"card.h\"\nint Card::requestA() { return 1; }\nint Card::readSerial() { return 2; }\n", "src/card.h": "class Card { public: int requestA(); int readSerial(); };\n" });
  assert.ok(!suggestQuestions(reader).includes(asks));
});

test("finding these files stays quick in a big project", async () => {
  const map = await mapOf(express);
  const many = { ...map, files: Array.from({ length: 20_000 }, (_, i) => ({ ...map.files[i % map.files.length], path: `src/${"a".repeat(i % 60)}/routes/api/v1/${i}-handlers.ts` })) };
  assert.ok(quickest(600, () => () => answeringFiles(many, () => false)) < 600);
});
