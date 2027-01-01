// Some files are in every project that uses a toolkit, or have a name that the toolkit looks for. Those have one fixed job.
import assert from "node:assert/strict";
import { test } from "node:test";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf } from "./helpers.ts";

type Files = Parameters<typeof mapOf>[0];
/** What every file says it's for, without the files that don't matter here. */
async function says(files: Files) {
  const purposes = purposesOf(await mapOf(files));
  return (path: string) => purposes.get(path)?.text;
}

test("the parts and the settings of a Django site say what they're for", async () => {
  const of = await says({
    "manage.py": "import django\n",
    "shop/apps.py": 'from django.apps import AppConfig\n\nclass ShopConfig(AppConfig):\n    name = "shop"\n',
    "site/settings/base.py": "DEBUG = False\n",
    "site/settings/dev.py": "from .base import *\nDEBUG = True\n",
    "site/settings/production.py": "from .base import *\n",
    "site/settings/tests.py": "from .base import *\n",
    "phone/apps.py": "class PhoneApps:\n    names = []\n",
  });
  assert.equal(of("shop/apps.py"), "Tells Django about this part of the site: shop.");
  assert.equal(of("site/settings/base.py"), "Settings that the others in this folder start from.");
  assert.equal(of("site/settings/dev.py"), "Settings for working on the project on your own computer.");
  assert.equal(of("site/settings/production.py"), "Settings for when people really use it.");
  assert.equal(of("site/settings/tests.py"), "Settings for when the tests run.");
  assert.doesNotMatch(of("phone/apps.py")!, /Django/, "this one has nothing to do with Django");
});

test("the files that Laravel starts with say what they're for", async () => {
  const of = await says({
    "app/Http/Controllers/Controller.php": "<?php\nnamespace App\\Http\\Controllers;\nabstract class Controller {}\n",
    "app/Http/Kernel.php": "<?php\nnamespace App\\Http;\nclass Kernel extends HttpKernel { protected $middleware = []; }\n",
    "app/Console/Kernel.php": "<?php\nnamespace App\\Console;\nclass Kernel extends ConsoleKernel { protected function schedule($s) {} }\n",
    "app/Exceptions/Handler.php": "<?php\nnamespace App\\Exceptions;\nclass Handler extends ExceptionHandler { public function report($e) {} }\n",
  });
  assert.equal(of("app/Http/Controllers/Controller.php"), "Holds what all the code that answers requests shares.");
  assert.equal(of("app/Http/Kernel.php"), "Lists what runs before a request is answered.");
  assert.equal(of("app/Console/Kernel.php"), "Says which commands run by themselves, and when.");
  assert.equal(of("app/Exceptions/Handler.php"), "Decides what happens when something goes wrong.");
});

test("the program doesn't start in the settings of Storybook, and Next.js finds its files by name", async () => {
  const of = await says({
    ".storybook/main.ts": 'export default { stories: ["../src/**/*.stories.tsx"] };\n',
    ".storybook/preview.ts": "export default { parameters: {} };\n",
    "src/main.ts": "console.log(1);\n",
    "src/middleware.ts": 'import { NextResponse } from "next/server";\nexport function middleware() { return NextResponse.next(); }\n',
    "src/lib/supabase/middleware.ts": 'import { NextResponse } from "next/server";\nexport function updateSession() { return NextResponse.next(); }\n',
    "src/net/proxy.ts": "export function proxy() { return 1; }\n",
    "src/app/robots.ts": "export default function robots() { return {}; }\n",
    "src/app/sitemap.ts": "export default function sitemap() { return []; }\n",
    "src/app/[page]/opengraph-image.tsx": "export default function Image() { return <b />; }\n",
  });
  assert.equal(of(".storybook/main.ts"), "Settings for Storybook, which shows the parts of the screen one by one.");
  assert.equal(of(".storybook/preview.ts"), "Says how Storybook shows the parts of the screen.");
  assert.match(of("src/main.ts")!, /starts here/);
  assert.equal(of("src/middleware.ts"), "Runs before a page of the site opens.");
  assert.doesNotMatch(of("src/lib/supabase/middleware.ts")!, /Runs before a page/, "Next.js doesn't look there");
  assert.doesNotMatch(of("src/net/proxy.ts")!, /Runs before a page/);
  assert.equal(of("src/app/robots.ts"), "Tells search engines which pages they may visit.");
  assert.equal(of("src/app/sitemap.ts"), "Lists the site's pages for search engines.");
  assert.equal(of("src/app/[page]/opengraph-image.tsx"), "Draws the picture that shows when someone shares a link to the site.");
});

test("the parts of an app made with Angular, and of a server made with Nest, say what they're for", async () => {
  const angular = 'import { Component } from "@angular/core";\n', nest = 'import { Module } from "@nestjs/common";\n';
  const of = await says({
    "web/src/app/app.component.ts": `${angular}@Component({})\nexport class AppComponent {}\n`,
    "web/src/app/todo/todo.component.ts": `${angular}@Component({})\nexport class TodoComponent {\n  ngOnInit() {}\n  addList() {}\n  deleteList() {}\n}\n`,
    "web/src/app/app.module.ts": `${angular}export class AppModule {}\n`,
    "web/src/app/duration.pipe.ts": `${angular}export class DurationPipe { transform() {} }\n`,
    "api/src/app.module.ts": `${nest}@Module({})\nexport class AppModule {}\n`,
    "api/src/article/article.module.ts": `${nest}@Module({})\nexport class ArticleModule { configure() {} }\n`,
  });
  assert.equal(of("web/src/app/app.component.ts"), "The frame around every page of the app.");
  assert.equal(of("web/src/app/todo/todo.component.ts"), "Draws a part of the screen: todo. It can add list and delete list.");
  assert.equal(of("web/src/app/app.module.ts"), "Puts the app together.");
  assert.equal(of("web/src/app/duration.pipe.ts"), "Changes how something is shown: duration.");
  assert.equal(of("api/src/app.module.ts"), "Puts the server together.");
  assert.equal(of("api/src/article/article.module.ts"), "Puts together one part of the server: article.");
});

test("what guards pages, catches mistakes and logs people in says so", async () => {
  const router = 'import { Navigate, Outlet } from "react-router-dom";\n';
  const of = await says({
    "client/PrivateRoute.jsx": `${router}export default function PrivateRoute() { return <Outlet />; }\n`,
    "client/AdminRoute.js": `${router}export default function AdminRoute({ children }) { return children; }\n`,
    "client/map/PrivateRoute.js": "export const PrivateRoute = { from: 1, to: 2 };\n",
    "server/utils/catchAsync.js": "module.exports = (fn) => (req, res, next) => fn(req, res, next).catch(next);\n",
    "server/config/passport.js": 'const { Strategy } = require("passport-local");\nmodule.exports = (passport) => passport.use(new Strategy());\n',
  });
  assert.equal(of("client/PrivateRoute.jsx"), "Keeps pages closed for people who haven't logged in.");
  assert.equal(of("client/AdminRoute.js"), "Keeps pages closed for everyone who isn't an admin.");
  assert.doesNotMatch(of("client/map/PrivateRoute.js")!, /logged in/, "a road that nobody else may use");
  assert.match(of("server/utils/catchAsync.js")!, /^Passes on what goes wrong while a request is answered/);
  assert.equal(of("server/config/passport.js"), "Says how people log in, with Passport.");
});

test("so do the files that .NET, Java, Flutter and React Native put in a project", async () => {
  const of = await says({
    "Web/Startup.cs": "using Microsoft.AspNetCore.Builder;\npublic class Startup { public void ConfigureServices() {} public void Configure() {} }\n",
    "Web/GlobalUsings.cs": "global using System.Linq;\n",
    "Web/App_Start/RouteConfig.cs": "using System.Web.Routing;\npublic class RouteConfig { public static void RegisterRoutes() {} }\n",
    "src/shop/cart/package-info.java": "@NonNullApi\npackage shop.cart;\n",
    "src/shop/order/package-info.java": "/** Everything about an order that someone placed in the shop. */\npackage shop.order;\n",
    "src/shop/Constants.java": "package shop;\npublic class Constants { public static final int MOST = 9; }\n",
    "ios/Runner/AppDelegate.swift": "import Flutter\nimport UIKit\nclass AppDelegate: FlutterAppDelegate {}\n",
    "android/app/src/main/kotlin/shop/MainActivity.kt": "package shop\nimport io.flutter.embedding.android.FlutterActivity\nclass MainActivity: FlutterActivity()\n",
  });
  assert.equal(of("Web/Startup.cs"), "Puts the server together when it starts.");
  assert.equal(of("Web/GlobalUsings.cs"), "Names the packages that every file around it can use.");
  assert.equal(of("Web/App_Start/RouteConfig.cs"), "Says which address leads to which code.");
  assert.equal(of("src/shop/cart/package-info.java"), "Tells Java about the folder that it's in: cart.");
  assert.equal(of("src/shop/order/package-info.java"), "Everything about an order that someone placed in the shop.", "the author's own words come first");
  assert.equal(of("src/shop/Constants.java"), "Holds fixed values that other code uses.");
  assert.equal(of("ios/Runner/AppDelegate.swift"), "Runs when the iPhone app opens.");
  assert.equal(of("android/app/src/main/kotlin/shop/MainActivity.kt"), "Opens the app on Android.");
});

test("a number in front of a name says when it's its turn, and not what it's about", async () => {
  const of = await says({ "plugins/0.auth.ts": "start();\n", "plugins/01.scroll.client.ts": "start();\n", "pages/404.old.ts": "start();\n", "tests/12.spec.ts": 'test("x", () => {});\n' });
  assert.equal(of("plugins/0.auth.ts"), "Judging by its name, it's about: auth.");
  assert.equal(of("plugins/01.scroll.client.ts"), "Judging by its name, it's about: scroll.");
  assert.match(of("pages/404.old.ts")!, /404/);
  assert.match(of("tests/12.spec.ts")!, /12/);
});
