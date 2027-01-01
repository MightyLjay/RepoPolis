import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRepoMap } from "../lib/analyze.ts";
import { expandUse } from "../lib/languages.ts";
import { NameIndex, type ReadFile } from "../lib/names.ts";
import { nodeParser } from "../lib/parser-node.ts";
import { nameOfGoProject } from "../lib/project.ts";
import { Resolver } from "../lib/resolve.ts";
import { mapOf, quickest, roadsFrom } from "./helpers.ts";

test("Python: 'import flask' finds the package, not a test file with the same name", async () => {
  const project = {
    "pyproject.toml": "",
    "src/flask/__init__.py": "from .app import Flask\nfrom . import json",
    "src/flask/app.py": "import typing as t\nfrom .json.provider import Provider\n\nclass Flask: pass",
    "src/flask/typing.py": "",
    "src/flask/json/__init__.py": "import json",
    "src/flask/json/provider.py": "class Provider: pass",
    "tests/test_app.py": "import flask\nfrom flask import json",
    "tests/apps/inner/flask.py": "",
  };
  assert.deepEqual(await roadsFrom("tests/test_app.py", project), ["src/flask/__init__.py", "src/flask/json/__init__.py"]);
  assert.deepEqual(await roadsFrom("src/flask/__init__.py", project), ["src/flask/app.py", "src/flask/json/__init__.py"]);
  // "import typing" is Python's own module, even though flask has a typing.py next to it.
  assert.deepEqual(await roadsFrom("src/flask/app.py", project), ["src/flask/json/provider.py"]);
  assert.deepEqual(await roadsFrom("src/flask/json/__init__.py", project), []);
});

test("Python: a Django site is connected by the names in its strings", async () => {
  const project = {
    "manage.py": 'import os\n\ndef main():\n    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "mysite.settings")\n',
    "mysite/__init__.py": "",
    "mysite/settings.py": `INSTALLED_APPS = [
    "polls.apps.PollsConfig",
    "django.contrib.admin",
    "news",
]
MIDDLEWARE = ["mysite.middleware.Logger", "whitenoise.middleware.WhiteNoiseMiddleware"]
ROOT_URLCONF = "mysite.urls"
WSGI_APPLICATION = 'mysite.wsgi.application'
LANGUAGE_CODE = "polls.models"
`,
    "mysite/urls.py": `"""
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.urls import include, path
urlpatterns = [
    path("polls/", include("polls.urls")),
    path("news/", include(("news.urls", "news"), namespace="news")),
    path("accounts/", include("allauth.urls")),
    # path("shop/", include("shop.urls")),
    path("api/", include(router.urls)),
]
`,
    "mysite/wsgi.py": 'import os\nos.environ.setdefault("DJANGO_SETTINGS_MODULE", "mysite.settings")\n',
    "mysite/middleware.py": "class Logger: pass\n",
    "polls/__init__.py": "", "polls/apps.py": "class PollsConfig: pass\n", "polls/urls.py": "from . import views\n", "polls/views.py": "", "polls/models.py": "",
    "news/__init__.py": "", "news/urls.py": "", "news/plugins.py": 'import importlib\nimportlib.import_module("news.extra")\nprint("polls.models", len("polls.views"))\n', "news/extra.py": "",
    "blog/__init__.py": "", "blog/urls.py": "", "shop/__init__.py": "", "shop/urls.py": "",
  };
  assert.deepEqual(await roadsFrom("manage.py", project), ["mysite/settings.py"]);
  assert.deepEqual(await roadsFrom("mysite/settings.py", project), ["mysite/middleware.py", "mysite/urls.py", "mysite/wsgi.py", "polls/apps.py"]);
  assert.deepEqual(await roadsFrom("mysite/urls.py", project), ["news/urls.py", "polls/urls.py"], "not what a comment says");
  assert.deepEqual(await roadsFrom("news/plugins.py", project), ["news/extra.py"], "any other string is only text");
  const { files } = await mapOf(project);
  assert.deepEqual(files.find((f) => f.path === "mysite/urls.py")?.external, ["allauth", "django"]);

  // Without the parser, a text search still finds the way from "manage.py" to every part.
  for (const [path, found] of [["manage.py", "mysite.settings"], ["mysite/settings.py", "mysite.urls"], ["mysite/urls.py", "polls.urls"], ["mysite/urls.py", "news.urls"]] as const) {
    const { imports } = await nodeParser.read("python", project[path], true);
    assert.ok(imports.includes(found) && !imports.includes("blog.urls") && !imports.includes("shop.urls"), `${path} → ${found}: ${imports}`);
  }
});

test("JavaScript: a project can import itself by the name in package.json", async () => {
  const roads = await roadsFrom("test/main.ts", {
    "package.json": `{ "name": "ky", "exports": { ".": "./distribution/index.js", "./errors": "./distribution/errors.js" } }`,
    "source/index.ts": "", "source/errors.ts": "",
    "test/main.ts": `import ky from "ky"; import "ky/errors"; import react from "react";`,
  });
  assert.deepEqual(roads, ["source/errors.ts", "source/index.ts"]);
});

test("JavaScript: tsconfig shortcuts work, comments and 'extends' included", async () => {
  const roads = await roadsFrom("apps/web/page.tsx", {
    "tsconfig.base.json": `{
      // shared by every app
      "compilerOptions": { "baseUrl": ".", "paths": { "@shared/*": ["packages/shared/src/*"], }, },
    }`,
    "apps/web/tsconfig.json": `{ "extends": "../../tsconfig.base.json" }`,
    "packages/shared/src/money.ts": "",
    "apps/web/page.tsx": `import { money } from "@shared/money"`,
  });
  assert.deepEqual(roads, ["packages/shared/src/money.ts"]);
});

test("JavaScript: a baseUrl folder with the same name as a package doesn't hide the package", async () => {
  const project = {
    "package.json": `{ "name": "shop", "dependencies": { "react": "^19.0.0" } }`,
    "tsconfig.json": `{ "compilerOptions": { "baseUrl": "src" } }`,
    "src/react/hooks.ts": "", // the project's own helpers for React, with no index file
    "src/components/index.ts": "",
    "src/widgets/Card/Card.tsx": "", // a folder of its own with no index file, and no package with its name
    "src/utils/money.ts": "",
    "src/app.tsx": `import React from "react";\nimport { Button } from "components";\nimport "widgets/Card";\nimport { money } from "utils/money";`,
  };
  // The project depends on react, so a folder that's only called react doesn't hide it.
  assert.deepEqual(await roadsFrom("src/app.tsx", project), ["src/components/index.ts", "src/utils/money.ts", "src/widgets/Card/ (folder)"]);
  const app = (await mapOf(project)).files.find((f) => f.path === "src/app.tsx")!;
  assert.deepEqual(app.external, ["react"]);
  // A file is another thing: TypeScript takes it from baseUrl before the package.
  assert.deepEqual(await roadsFrom("src/app.tsx", { ...project, "src/app.tsx": `import { useCart } from "react/hooks";` }), ["src/react/hooks.ts"]);
  // "*" in paths works like baseUrl.
  const starred = { ...project, "tsconfig.json": `{ "compilerOptions": { "paths": { "*": ["src/*"] } } }` };
  assert.deepEqual((await mapOf(starred)).files.find((f) => f.path === "src/app.tsx")!.external, ["react"]);

  // Node's own modules are never listed in package.json, and a folder called util or events doesn't hide them either.
  const server = {
    "package.json": `{ "dependencies": { "express": "^5.0.0" } }`,
    "tsconfig.json": `{ "compilerOptions": { "baseUrl": "src" } }`,
    "src/util/format.ts": "", "src/events/onCreate.ts": "",
    "src/app.ts": `import { inspect } from "util";\nimport { EventEmitter } from "events";\nimport express from "express";`,
  };
  assert.deepEqual(await roadsFrom("src/app.ts", server), []);
  assert.deepEqual((await mapOf(server)).files.find((f) => f.path === "src/app.ts")!.external, ["events", "express", "util"]);

  // A shortcut written out in paths says where that name lives, even when a package.json lists it too.
  const shortcut = {
    "package.json": `{ "dependencies": { "shared": "file:../shared" } }`,
    "tsconfig.json": `{ "compilerOptions": { "paths": { "shared/*": ["libs/shared/*"] } } }`,
    "libs/shared/models/User.ts": "",
    "src/app.ts": `import { User } from "shared/models";`,
  };
  assert.deepEqual(await roadsFrom("src/app.ts", shortcut), ["libs/shared/models/ (folder)"]);
});

test("JavaScript: packages in a monorepo import each other by name", async () => {
  const project = {
    "packages/ui/package.json": `{ "name": "@org/ui", "main": "dist/index.js" }`,
    "packages/ui/src/index.ts": "", "packages/ui/src/button.ts": "",
    "packages/app/package.json": `{ "name": "@org/app", "imports": { "#db": "./src/db.ts" } }`,
    "packages/app/src/db.ts": "",
    "packages/app/src/main.ts": `import { a } from "@org/ui"; import b from "@org/ui/button"; import db from "#db";`,
  };
  assert.deepEqual(await roadsFrom("packages/app/src/main.ts", project), ["packages/app/src/db.ts", "packages/ui/src/button.ts", "packages/ui/src/index.ts"]);
});

test("Go: go.mod says which imports are ours, and the names used pick the files", async () => {
  const project = {
    "go.mod": "module github.com/gin-gonic/gin\n\ngo 1.21",
    "gin.go": `package gin\nimport (\n\t"fmt"\n\tr "github.com/gin-gonic/gin/render"\n\t"github.com/other/render"\n)\nfunc New() *Engine { fmt.Print(r.JSON{}); return helper() }\ntype Engine struct {}`,
    "utils.go": "package gin\nfunc helper() *Engine { return nil }",
    "unused.go": "package gin\n// helper() in a comment doesn't count\nfunc Other() {}",
    "render/json.go": "package render\ntype JSON struct {}",
    "render/xml.go": "package render\ntype XML struct {}",
  };
  assert.deepEqual(await roadsFrom("gin.go", project), ["~render/json.go", "~utils.go"]);
  assert.deepEqual(await roadsFrom("unused.go", project), []);
  const gin = (await mapOf(project)).files.find((f) => f.path === "gin.go")!;
  assert.deepEqual(gin.external, ["fmt", "github.com/other/render"]);
});

test("Go: a project from before go.mod is called what its own imports call it", async () => {
  const project = {
    "main.go": `package main\n\nimport (\n\t"log"\n\t"net/http"\n\n\t"github.com/ana/shop/store"\n\tv "github.com/ana/shop/web/views"\n\t"github.com/gorilla/mux"\n)\n\nfunc main() {\n\tstore.Open()\n\tlog.Fatal(http.ListenAndServe(":80", v.Home(mux.NewRouter())))\n}\n`,
    "store/store.go": "package store\n\nfunc Open() {}\n",
    "web/views/home.go": `package views\n\nimport "github.com/ana/shop/store"\n\nfunc Home(r any) any {\n\tstore.Open()\n\treturn r\n}\n`,
    "log/log.go": "package log\n\nfunc Fatal(err error) {}\n",
  };
  assert.deepEqual(await roadsFrom("main.go", project), ["~store/store.go", "~web/views/home.go"]);
  assert.deepEqual(await roadsFrom("web/views/home.go", project), ["~store/store.go"]);
  assert.deepEqual((await mapOf(project)).files.find((f) => f.path === "main.go")?.external, ["github.com/gorilla/mux", "log", "net/http"]);
  // A name without a host, as in "shop/store".
  const short = Object.fromEntries(Object.entries(project).map(([path, code]) => [path, code.replaceAll("github.com/ana/shop", "shop")]));
  assert.deepEqual(await roadsFrom("main.go", short), ["~store/store.go", "~web/views/home.go"]);
  // The whole workspace of Go, with what comes with Go under "src/log" too.
  const workspace = Object.fromEntries(Object.entries(short).map(([path, code]) => [path.startsWith("log/") ? `src/${path}` : `src/shop/${path}`, code]));
  assert.deepEqual(await roadsFrom("src/shop/main.go", workspace), ["~src/shop/store/store.go", "~src/shop/web/views/home.go"]);
  // A library that someone copied into a folder of their own is still found.
  const copied = { ...project, "lib/src/github.com/gorilla/mux/mux.go": "package mux\n\nfunc NewRouter() {}\n" };
  assert.deepEqual(await roadsFrom("main.go", copied), ["~lib/src/github.com/gorilla/mux/mux.go", "~store/store.go", "~web/views/home.go"]);
});

test("Go: a library with a folder called like ours doesn't name the project", async () => {
  const project = {
    "main.go": `package main\n\nimport (\n\t"github.com/big/kit/log"\n\t"github.com/big/kit/metrics"\n\t"github.com/big/kit/store"\n\t"google.golang.org/appengine/log"\n)\n\nfunc main() {\n\tlog.Info(metrics.New(), store.Open())\n}\n`,
    "store/store.go": "package store\n\nfunc Open() {}\n",
  };
  assert.deepEqual(await roadsFrom("main.go", project), []);
});

test("Go: the name of a project is found in a moment, whatever the code looks like", () => {
  for (const strange of ['"a/'.repeat(40_000), `import "${"a/".repeat(60_000)}`, `\t"${"a".repeat(99)}/`.repeat(1500), " \t".repeat(60_000)]) {
    const took = quickest(300, () => () => nameOfGoProject(["main.go", "a/b.go"].map((path) => ({ path, content: strange, bytes: strange.length }))));
    assert.ok(took < 300, `${took} ms for ${JSON.stringify(strange.slice(0, 20))}`);
  }
});

test("Rust: grouped imports reach every file they name", async () => {
  const project = {
    "Cargo.toml": `[package]\nname = "my-tool"`,
    "src/main.rs": "mod cli; mod exec; mod walk;\nuse crate::{cli::Opts, exec::{Job, self}, walk as w};\nuse std::{fs, io};",
    "src/cli.rs": "mod tests { use super::*; }", "src/exec/mod.rs": "", "src/walk.rs": "", "src/lib.rs": "",
    "tests/it.rs": "use my_tool::cli::Opts;",
  };
  assert.deepEqual(await roadsFrom("src/main.rs", project), ["src/cli.rs", "src/exec/mod.rs", "src/walk.rs"]);
  assert.deepEqual(await roadsFrom("tests/it.rs", project), ["src/cli.rs"]);
  // "super" inside an inline module is the same file, so there's no road.
  assert.deepEqual(await roadsFrom("src/cli.rs", project), []);
});

test("Rust: self and super lead to the modules inside and around a file", async () => {
  const project = {
    "Cargo.toml": `[package]\nname = "shop"`,
    "src/main.rs": "mod config;\nmod net;\n\nfn main() {\n    net::client::run();\n}\n",
    "src/config.rs": "pub struct Settings;\n",
    "src/net/mod.rs": "pub mod client;\npub mod errors;\n\npub use self::errors::NetError;\n",
    "src/net/errors.rs": "pub struct NetError;\n",
    "src/net/client.rs": "mod pool;\n\nuse self::pool::Pool;\nuse super::errors::NetError;\nuse super::super::config::Settings;\n\npub fn run() {}\n",
    "src/net/client/pool.rs": "use super::super::errors::NetError;\n\npub struct Pool;\n",
  };
  assert.deepEqual(await roadsFrom("src/net/client.rs", project), ["src/config.rs", "src/net/client/pool.rs", "src/net/errors.rs"]);
  assert.deepEqual(await roadsFrom("src/net/client/pool.rs", project), ["src/net/errors.rs"]);
  assert.deepEqual(await roadsFrom("src/net/mod.rs", project), ["src/net/client.rs", "src/net/errors.rs"]);
});

test("PHP: grouped imports, composer namespaces and __DIR__ work", async () => {
  const roads = await roadsFrom("app/Home.php", {
    "composer.json": `{ "autoload": { "psr-4": { "App\\\\": "app/" } } }`,
    "app/Home.php": `<?php\nnamespace App;\nuse App\\Models\\{User, Post as P};\nuse Vendor\\Thing;\nrequire_once __DIR__ . '/../config.php';`,
    "app/Models/User.php": "<?php class User {}", "app/Models/Post.php": "<?php class Post {}", "config.php": "<?php",
  });
  assert.deepEqual(roads, ["app/Models/Post.php", "app/Models/User.php", "config.php"]);
});

test("Java and Kotlin: imports and same-folder classes are found", async () => {
  const project = {
    "src/main/java/com/shop/Cart.java": "package com.shop;\nimport com.shop.pay.Card;\nimport java.util.List;\nclass Cart { Item item; Card card; }",
    "src/main/java/com/shop/Item.java": "package com.shop;\nclass Item {}",
    "src/main/java/com/shop/pay/Card.java": "package com.shop.pay;\npublic class Card {}",
    "src/main/kotlin/com/shop/App.kt": "package com.shop\nimport com.shop.pay.Card\nimport com.shop.pay.*\nfun main() { Card() }",
  };
  assert.deepEqual(await roadsFrom("src/main/java/com/shop/Cart.java", project), ["src/main/java/com/shop/pay/Card.java", "~src/main/java/com/shop/Item.java"]);
  assert.deepEqual(await roadsFrom("src/main/kotlin/com/shop/App.kt", project), ["src/main/java/com/shop/pay/Card.java"]);
});

test("Kotlin: an import that names a class in a file with another name is an estimate", async () => {
  const roads = await roadsFrom("src/main/kotlin/com/shop/App.kt", {
    "src/main/kotlin/com/shop/App.kt": "package com.shop\nimport com.shop.pay.Card\nimport com.shop.pay.Wallet\nfun main() { Card(); Wallet() }",
    "src/main/kotlin/com/shop/pay/Cards.kt": "package com.shop.pay\nclass Card\nclass Visa",
    "src/main/kotlin/com/shop/pay/Wallet.kt": "package com.shop.pay\nclass Wallet",
  });
  // Wallet.kt is the file the import names. Card was found by matching the name with what Cards.kt declares.
  assert.deepEqual(roads, ["src/main/kotlin/com/shop/pay/Wallet.kt", "~src/main/kotlin/com/shop/pay/Cards.kt"]);

  // An import that names the file itself makes the road exact, whichever import comes first.
  for (const imports of ["import com.shop.pay.Card\nimport com.shop.pay.Cards", "import com.shop.pay.Cards\nimport com.shop.pay.Card"]) {
    const both = await roadsFrom("src/main/kotlin/com/shop/App.kt", {
      "src/main/kotlin/com/shop/App.kt": `package com.shop\n${imports}\nfun main() { Card() }`,
      "src/main/kotlin/com/shop/pay/Cards.kt": "package com.shop.pay\nclass Card\nobject Cards",
    });
    assert.deepEqual(both, ["src/main/kotlin/com/shop/pay/Cards.kt"], imports);
  }
});

test("Ruby: names are matched with their module, and code never points at tests", async () => {
  const project = {
    "lib/base.rb": "module Sinatra\n  class Request; end\n  class Base; end\nend\nServer.run",
    "lib/frame.rb": "module Rack\n  module Protection\n    class Frame\n      def go; Rack::Request.new; end\n    end\n  end\nend",
    "spec/frame_spec.rb": "describe Rack::Protection::Frame do\nend\nclass Server; end",
  };
  assert.deepEqual(await roadsFrom("spec/frame_spec.rb", project), ["~lib/frame.rb"]);
  assert.deepEqual(await roadsFrom("lib/frame.rb", project), []); // Rack::Request isn't Sinatra::Request
  assert.deepEqual(await roadsFrom("lib/base.rb", project), []);
});

test("a file that adds to Ruby, Rails or a library isn't what all code with that name uses", async () => {
  const project = {
    "config/initializers/console.rb": "module Rails\n  module Console\n    def admin; end\n  end\nend",
    "lib/core.rb": "class String\n  def shout; end\nend",
    "lib/keys.rb": "module Devise\n  # Signs in with a key.\n  class KeyStrategy\n    def go; end\n  end\nend",
    "lib/shop.rb": "module Shop\n  class Cart; end\nend",
    "app/user.rb": "class User\n  def go\n    Rails.logger.info(String.new)\n    Devise.friendly_token\n  end\nend",
    "app/order.rb": "class Order\n  def go\n    Shop.open\n    Devise::KeyStrategy.new\n    include Rails::Console\n  end\nend",
  };
  assert.deepEqual(await roadsFrom("app/user.rb", project), []);
  assert.deepEqual((await roadsFrom("app/order.rb", project)).sort(), ["~config/initializers/console.rb", "~lib/keys.rb", "~lib/shop.rb"]);
});

test("Kotlin: a function called String isn't what every String in the folder uses", async () => {
  const roads = await roadsFrom("src/main/kotlin/com/shop/App.kt", {
    "src/main/kotlin/com/shop/App.kt": "package com.shop\nclass App(val name: String, val card: Card)",
    "src/main/kotlin/com/shop/Text.kt": "package com.shop\nfun String(vararg points: Int): String = \"\"",
    "src/main/kotlin/com/shop/Card.kt": "package com.shop\nclass Card",
  });
  assert.deepEqual(roads.map((road) => road.replace("~", "")), ["src/main/kotlin/com/shop/Card.kt"]);
});

test("C#: List<Order> isn't a class called List, and [Fact] isn't a class called Fact", async () => {
  const project = {
    "Web/Shop.cs": "using System;\nnamespace Web;\npublic class Shop {\n    [Fact]\n    public void Open() { }\n    [Slow(1)]\n    public List<Order> All(Repo<Order> repo) { return new List<Order>(); }\n}",
    "Web/Page.cs": "public class Page {\n    Fact fact = new Fact();\n    Repo repo;\n}",
    "Web/List.cs": "public class List : Part { }",
    "Web/Fact.cs": "public class Fact { }",
    "Web/SlowAttribute.cs": "public class SlowAttribute : Attribute { }",
    "Web/Order.cs": "public class Order { }",
    "Web/RepoOfOne.cs": "public class Repo<T> { }",
  };
  assert.deepEqual((await roadsFrom("Web/Shop.cs", project)).sort(), ["~Web/Order.cs", "~Web/RepoOfOne.cs", "~Web/SlowAttribute.cs"]);
  assert.deepEqual((await roadsFrom("Web/Page.cs", project)).sort(), ["~Web/Fact.cs", "~Web/RepoOfOne.cs"]);
});

test("a name that a file imports isn't the one from its own folder", async () => {
  const at = "src/main/java/com/shop/";
  const java = {
    [`${at}App.java`]: "package com.shop;\nimport android.os.Handler;\nclass App { Handler handler; Card card; }",
    [`${at}Handler.java`]: "package com.shop;\nclass Handler {}",
    [`${at}Card.java`]: "package com.shop;\nclass Card {}",
  };
  assert.deepEqual(await roadsFrom(`${at}App.java`, java), [`~${at}Card.java`]);

  const php = (name: string, body = "", use = "") => `<?php\nnamespace Log\\Handler;\n${use}\nclass ${name} { ${body} }`;
  const log = {
    "src/Handler/Mail.php": php("Mail extends Card", "function at(): \\DateTime {}", "use Psr\\Card as OtherCard;\nuse Psr\\Clock;"),
    "src/Handler/Handler.php": php("Handler"),
    "src/Handler/DateTime.php": php("DateTime"),
    "src/Handler/Clock.php": php("Clock"),
    "src/Handler/Card.php": php("Card"),
  };
  assert.deepEqual(await roadsFrom("src/Handler/Mail.php", log), ["~src/Handler/Card.php"]);
});

test("Swift: a List on the screen is SwiftUI's, and not the project's own type List", async () => {
  const project = {
    "Models/List.swift": "struct List {\n  let title: String\n}",
    "Views/Menu.swift": "import SwiftUI\nstruct Menu: View {\n  var body: some View { Text(\"Menu\") }\n}",
    "Views/Home.swift": "import SwiftUI\nstruct Home: View {\n  var body: some View {\n    List {\n      Menu()\n    }\n    List(names) { name in Text(name) }\n  }\n}",
    "Env/Account.swift": "class Account {\n  var lists: [List] = []\n}",
    "Env/Newest.swift": "class Newest {\n  var newest: List { lists[0] }\n}",
  };
  assert.deepEqual(await roadsFrom("Views/Home.swift", project), ["~Views/Menu.swift"]);
  assert.deepEqual(await roadsFrom("Env/Account.swift", project), ["~Models/List.swift"]);
  assert.deepEqual(await roadsFrom("Env/Newest.swift", project), ["~Models/List.swift"]);
});

test("Ruby: 'require json' is Ruby's own, not the project's json.rb", async () => {
  const roads = await roadsFrom("test/json_test.rb", {
    "lib/sinatra/json.rb": "", "test/test_helper.rb": "",
    "test/json_test.rb": "require 'json'\nrequire 'test_helper'\nrequire 'sinatra/json'",
  });
  assert.deepEqual(roads, ["lib/sinatra/json.rb", "test/test_helper.rb"]);
});

test("Go: a struct field with the same name as a type isn't a road", async () => {
  const roads = await roadsFrom("render/json.go", {
    "go.mod": "module x.com/app",
    "render/json.go": "package render\ntype JSON struct {\n\tData any\n}\nfunc f() JSON { return JSON{Data: 1} }",
    "render/data.go": "package render\ntype Data struct {}",
  });
  assert.deepEqual(roads, []);
});

test("C#: project-wide names skip property names and benchmark code", async () => {
  const project = {
    "src/Builder.cs": "class Builder { string Sql; void M() { Sql = null; new Card(); new Poco(); } }",
    "src/Card.cs": "class Card {}", "benchmarks/Sql.cs": "class Sql {} class Poco {}",
  };
  assert.deepEqual(await roadsFrom("src/Builder.cs", project), ["~src/Card.cs"]);
});

test("C and C++: includes written with backslashes, as on Windows, are followed", async () => {
  const project = {
    "src/main.c": '#include "sub\\util.h"\n#include "..\\include\\api.h"\n#include <stdio.h>\nint main(void) { return 0; }',
    "src/sub/util.h": "",
    "include/api.h": "",
    "app/view.cpp": '#include "widgets\\button.hpp"\n',
    "app/widgets/button.hpp": "",
  };
  assert.deepEqual(await roadsFrom("src/main.c", project), ["include/api.h", "src/sub/util.h"]);
  assert.deepEqual(await roadsFrom("app/view.cpp", project), ["app/widgets/button.hpp"]);
});

test("a website's missing files are listed as broken, and only those", async () => {
  const map = await mapOf({
    "index.html": `<a href="gone.html">x</a><a href="about.html">y</a><img src="https://x.com/a.png"><img src="{{ logo }}.png"><a href="/api/data">z</a>`,
    "about.html": "",
  });
  assert.deepEqual(map.files.find((f) => f.path === "index.html")!.broken, ["gone.html"]);
});

test("Kotlin for several platforms: a file gets the version its own platform uses", async () => {
  const code = "package okio\nclass Buffer";
  const project = {
    "okio/src/commonMain/kotlin/okio/Buffer.kt": code, "okio/src/jvmMain/kotlin/okio/Buffer.kt": code, "okio/src/jsMain/kotlin/okio/Buffer.kt": code,
    "okio/src/commonMain/kotlin/okio/Segment.kt": "package okio\nclass Segment",
    "files/src/commonMain/kotlin/files/Fake.kt": "import okio.Buffer",
    "files/src/jvmMain/kotlin/files/Real.kt": "import okio.Buffer\nval b = Buffer()",
    "files/src/iosMain/kotlin/files/Apple.kt": "import okio.Buffer",
    "files/src/jsTest/kotlin/files/WebTest.kt": "import okio.*\nval b = Buffer()\nval s = Segment()",
    "app/src/main/kotlin/App.kt": "import okio.Buffer",
    "okio/src/jvmMain/kotlin/okio/Pool.kt": "package okio\nval s = Segment()",
  };
  const version = async (file: string) => (await roadsFrom(file, project)).map((road) => road.replace(/okio\/src\/(\w+)\/kotlin\/okio\//, "$1 "));
  assert.deepEqual(await version("files/src/commonMain/kotlin/files/Fake.kt"), ["commonMain Buffer.kt"]);
  assert.deepEqual(await version("files/src/jvmMain/kotlin/files/Real.kt"), ["jvmMain Buffer.kt"]);
  assert.deepEqual(await version("files/src/iosMain/kotlin/files/Apple.kt"), ["commonMain Buffer.kt"]);
  assert.deepEqual(await version("files/src/jsTest/kotlin/files/WebTest.kt"), ["~commonMain Segment.kt", "~jsMain Buffer.kt"]);
  assert.deepEqual(await version("app/src/main/kotlin/App.kt"), ["jvmMain Buffer.kt"]);
  // The same package in another platform's folder needs no import.
  assert.deepEqual(await version("okio/src/jvmMain/kotlin/okio/Pool.kt"), ["~commonMain Segment.kt"]);
});

test("Java: a test sees the classes of its own package, and the app doesn't see the tests", async () => {
  const project = {
    "src/main/java/shop/Cart.java": "package shop;\nclass Cart { Price p; Helper h; }",
    "src/main/java/shop/Price.java": "package shop;\nclass Price {}",
    "src/test/java/shop/CartTest.java": "package shop;\nclass CartTest { Cart c = new Cart(); }",
    "src/test/java/shop/Helper.java": "package shop;\nclass Helper {}",
  };
  assert.deepEqual(await roadsFrom("src/test/java/shop/CartTest.java", project), ["~src/main/java/shop/Cart.java"]);
  assert.deepEqual(await roadsFrom("src/main/java/shop/Cart.java", project), ["~src/main/java/shop/Price.java"]);
});

test("Dart: package imports follow pubspec.yaml, also when two apps have a package with the same name", async () => {
  const roads = await roadsFrom("apps/a/lib/main.dart", {
    "apps/a/pubspec.yaml": "name: shop\n", "apps/a/api/pubspec.yaml": "name: api", "apps/b/api/pubspec.yaml": "name: api",
    "apps/a/api/lib/api.dart": "", "apps/b/api/lib/api.dart": "", "apps/a/lib/http.dart": "", "apps/a/lib/cart.dart": "", "apps/a/lib/web.dart": "", "apps/a/lib/phone.dart": "", "apps/a/lib/main.part.dart": "",
    "apps/a/lib/main.dart": `import 'dart:io';
import 'package:api/api.dart' as api;
import 'package:shop/cart.dart' show Cart;
import 'package:http/http.dart';
import 'web.dart' if (dart.library.io) 'phone.dart';
part 'main.part.dart';`,
  });
  assert.deepEqual(roads, ["apps/a/api/lib/api.dart", "apps/a/lib/cart.dart", "apps/a/lib/main.part.dart", "apps/a/lib/phone.dart", "apps/a/lib/web.dart"]);
});

test("Swift: files use each other's types without an import, and a module comes from Package.swift", async () => {
  const project = {
    "Package.swift": `let package = Package(name: "Shop", targets: [\n.target(name: "Cart", dependencies: [.target(name: "Money")]),\n.target(name: "Money", path: "Code/Money")])`,
    "Sources/Cart/Cart.swift": "import Foundation\nimport Money\nstruct Cart { var total: Price }",
    "Sources/Cart/Empty.swift": "import Money",
    "Code/Money/Price.swift": "struct Price {}",
    "Sources/SwiftUI/Extra.swift": "",
    "App/Home.swift": "import SwiftUI\nlet cart = Cart()",
  };
  assert.deepEqual(await roadsFrom("Sources/Cart/Cart.swift", project), ["~Code/Money/Price.swift"]);
  assert.deepEqual(await roadsFrom("Sources/Cart/Empty.swift", project), ["Code/Money/ (folder)"]);
  assert.deepEqual(await roadsFrom("App/Home.swift", project), ["~Sources/Cart/Cart.swift"]); // SwiftUI is Apple's
});

test("Astro: imports at the top, tags and styles are all exact", async () => {
  const roads = await roadsFrom("src/pages/index.astro", {
    "src/pages/index.astro": `---\nimport Card from "../components/Card.astro";\nconst pages = await load();\n---\n<style>@import url("../base.css"); @import url("@org/ui/style.css");</style>\n<ul>{pages.map((p) => <li><a href="/about">{p.name}</a></li>)}</ul>\n<img src="/logo.svg" />\n<script>import "../menu";</script>`,
    "src/components/Card.astro": "", "src/base.css": "", "src/menu.ts": "", "src/pages/about.astro": "", "public/logo.svg": "",
  });
  assert.deepEqual(roads, ["public/logo.svg", "src/base.css", "src/components/Card.astro", "src/menu.ts"]);
});

test("when a project takes too long to read, the rest is searched and marked as estimated", async () => {
  const files = [{ path: "a.ts", content: 'import { b } from "./b";\nfunction go() {}', bytes: 40 }, { path: "b.ts", content: "", bytes: 0 }];
  const map = await buildRepoMap({ repo: { source: "local", name: "x", ref: "" }, files, skipped: 0 }, nodeParser, 0);
  assert.deepEqual(map.edges.map((e) => [e.to, e.estimated]), [["b.ts", true]]);
  assert.match(map.stats.parserNote!, /2 files were only searched quickly/);
});

test("C# names lead to the files that declare them, and never from .NET's own names into the project", async () => {
  const map = await mapOf({
    "src/App/Program.cs": "using System;\nusing System.Threading.Tasks;\nusing Acme.Shop.Data;\nusing Newtonsoft.Json;\nusing Acme;\nnamespace Acme.Shop;\nclass Program {}",
    "src/Threading/Tasks/Runner.cs": "namespace Acme.Shop.Work { class Runner {} }",
    "src/Data/Orders.cs": "namespace Acme.Shop.Data;\nclass Orders {}", "src/Data/Old/Orders2.cs": "namespace Acme.Shop.Data;\nclass Orders2 {}", "src/Data/Prices.cs": "namespace Acme.Shop.Data\n{\n  class Prices {}\n}",
  });
  assert.deepEqual(map.edges.map((e) => `${e.from} -> ${e.to} (${e.kind})`), ["src/App/Program.cs -> src/Data (folder)"]);
  assert.deepEqual(map.files.find((f) => f.path.endsWith("Program.cs"))!.external, ["Newtonsoft", "System"]);
});

test("a file with only types is found by its short name", async () => {
  assert.deepEqual(await roadsFrom("a.js", { "a.js": `import "./types"; import "./both";`, "types.d.ts": "", "both.d.ts": "", "both.js": "" }), ["both.js", "types.d.ts"]);
});

test("a package that lists both its types and its code leads to the code", async () => {
  const project = { "tsconfig.json": `{ "compilerOptions": { "paths": { "@acme/kit": ["./kit/types/index"] } } }`, "app/a.js": `import { x } from "@acme/kit"; import "@acme/types";`, "kit/package.json": `{ "name": "@acme/kit", "exports": { ".": { "types": "./types/index.d.ts", "import": "./src/index.js" } } }`, "kit/types/index.d.ts": "", "kit/src/index.js": "", "t/package.json": `{ "name": "@acme/types", "types": "./main.d.ts" }`, "t/main.d.ts": "" };
  assert.deepEqual(await roadsFrom("app/a.js", project), ["kit/src/index.js", "t/main.d.ts"]);
});

test("C#: a helper added to .NET's own namespace doesn't make System part of the project", async () => {
  const use = "using System;\nusing System.Diagnostics.CodeAnalysis;\nnamespace Shop;\nclass ";
  const project: Record<string, string> = { "src/Helpers/NotNull.cs": "namespace System.Diagnostics.CodeAnalysis;\nclass NotNullAttribute {}" };
  for (const name of ["Cart", "Price", "Order", "Till"]) project[`src/${name}.cs`] = `${use}${name} {}`;
  const map = await mapOf(project);
  assert.deepEqual(map.edges.filter((e) => e.to.startsWith("src/Helpers")), []);
  assert.ok(map.files.find((f) => f.path === "src/Cart.cs")!.external.includes("System"));
  // In .NET's own code, they are the project's.
  const own = await mapOf({ "Text/Reader.cs": "namespace System.Text;\nclass Reader {}", "IO/File.cs": "using System.Text;\nnamespace System.IO;\nclass File {}" });
  assert.deepEqual(own.edges.map((e) => [e.from, e.to]), [["IO/File.cs", "Text"]]);
});

test("SCSS and Less: every import is exact, also @use with settings and lists, and commented-out ones aren't", async () => {
  const project = {
    "styles/main.scss": [
      "// @import \"old\";", "/* @use \"older\"; */", "@use \"sass:math\";", "@use \"config\" as * with (", "  $gap: (1: 4px),", "  $note: \"a (b)\"", ");",
      "@forward \"list\" hide reset;", "@import \"variables\", \"mixins\";", ".a { background: url(\"img/#{$name}.png\"); }",
    ].join("\n"),
    "styles/_config.scss": "", "styles/_list.scss": "", "styles/_variables.scss": "", "styles/_mixins.scss": "", "styles/_old.scss": "", "styles/_older.scss": "",
    "site/main.less": "// @import \"old.less\";\n.a { .round(4px); }\n@import (reference) \"theme.less\";\n@import \"@{name}.less\";", "site/theme.less": "", "site/old.less": "",
  };
  const map = await mapOf(project);
  assert.deepEqual(map.edges.map((e) => [e.to, e.estimated]), [
    ["site/theme.less", false], ["styles/_config.scss", false], ["styles/_list.scss", false], ["styles/_variables.scss", false], ["styles/_mixins.scss", false],
  ]);
  assert.ok(map.files.every((f) => f.parsedBy === "tree-sitter"));
});

test("Sass: .sass files, .sass partials and index files are found the way Sass finds them", async () => {
  const roads = await roadsFrom("styles/main.scss", {
    "styles/main.scss": `@use "vars";\n@use "buttons";\n@use "theme";\n@import "grid";`,
    "styles/vars.sass": "",
    "styles/_buttons.sass": "",
    "styles/theme/index.scss": "",
    "styles/grid/_index.sass": "",
  });
  assert.deepEqual(roads, ["styles/_buttons.sass", "styles/grid/_index.sass", "styles/theme/index.scss", "styles/vars.sass"]);

  // Sass takes a plain .css file only when there's no Sass file or partial with that name. Less takes its own first.
  const twins = {
    "styles/main.scss": `@use "theme";\n@use "btn";`,
    "styles/theme.css": "", "styles/_theme.sass": "",
    "styles/btn.less": "", "styles/_btn.scss": "",
    "styles/site.less": `@import "btn";`,
  };
  assert.deepEqual(await roadsFrom("styles/main.scss", twins), ["styles/_btn.scss", "styles/_theme.sass"]);
  assert.deepEqual(await roadsFrom("styles/site.less", twins), ["styles/btn.less"]);
  // A plain .css file can't load Sass, so it takes the .css file.
  assert.deepEqual(await roadsFrom("styles/plain.css", { ...twins, "styles/plain.css": `@import "theme";` }), ["styles/theme.css"]);
});

test("C#: thousands of namespaces don't make each using slower", () => {
  // Every using that isn't found used to be compared with every namespace: 1.5 s here, longer the bigger the repo.
  const content = Array.from({ length: 20_000 }, (_, i) => `namespace Acme.Part${i} {}`).join("\n");
  const fresh = () => new Resolver([{ path: "src/a.cs", content, bytes: content.length }]);
  const ms = quickest(300, () => {
    const resolver = fresh();
    return () => { for (let i = 0; i < 5000; i++) resolver.resolve("c_sharp", `Other${i}`, "src/b.cs"); };
  });
  assert.ok(ms < 300, `5000 usings took ${ms} ms`);
  const resolver = fresh();
  assert.deepEqual(resolver.resolve("c_sharp", "Acme.Part7", "src/b.cs"), { kind: "folder", to: "src" });
  assert.equal(resolver.resolve("c_sharp", "Acme", "src/b.cs"), null, "the start of our own namespaces is ours, with no file of its own");
  assert.deepEqual(resolver.resolve("c_sharp", "Acm", "src/b.cs"), { kind: "external", name: "Acm" });
});

test("Go and Java: a folder import looks up the names a file uses, not every name in the folder", () => {
  // Every file that imported a folder was compared with every name the folder declares: 7.5 s for a made-up
  // Go project of 5,000 files, and longer the bigger its folders.
  const declared = 20_000;
  const reader = (path: string, language: string, content = "", names: number[] = []): ReadFile => ({
    source: { path, content, bytes: content.length },
    language,
    refs: { imports: [], urls: [], parsedBy: "tree-sitter", symbols: names.map((i) => ({ name: `Type${i}`, kind: "class", line: i + 1, lines: 1 })) },
  });
  const spread = (dir: string, ext: string, language: string) =>
    Array.from({ length: 100 }, (_, f) => reader(`${dir}/t${f}.${ext}`, language, "", Array.from({ length: declared / 100 }, (_, i) => i * 100 + f)));
  const goUsers = Array.from({ length: 1000 }, (_, i) => reader(`cmd/c${i}/main.go`, "go", `package main\nfunc run() { _ = api.Type${i + 5}{}; _ = api.Type${i + 1}{} }`));
  const javaUsers = Array.from({ length: 1000 }, (_, i) => reader(`src/main/java/app/c${i}/Main.java`, "java", `package app.c${i};\nclass Main { Type${i + 5} a; Type${i + 1} b; }`));
  const goIndex = () => new NameIndex([...spread("api", "go", "go"), ...goUsers]);
  const javaIndex = () => new NameIndex([...spread("src/main/java/api", "java", "java"), ...javaUsers]);
  const goFolder = [{ dir: "api", alias: "api" }];
  const javaFolder = [{ dir: "src/main/java/api", alias: "api" }];

  const ms = quickest(300, () => {
    const go = goIndex(), java = javaIndex();
    return () => {
      for (const file of goUsers) go.filesUsedBy(file, goFolder, new Set());
      for (const file of javaUsers) java.filesUsedBy(file, javaFolder, new Set());
    };
  });
  assert.ok(ms < 300, `2,000 files took ${ms} ms`);
  const go = goIndex(), java = javaIndex();

  // The roads still come in the order the folder declares its names, so the map doesn't change.
  assert.deepEqual(go.filesUsedBy(goUsers[0], goFolder, new Set()), [{ to: "api/t1.go", folder: "api" }, { to: "api/t5.go", folder: "api" }]);
  assert.deepEqual(java.filesUsedBy(javaUsers[0], javaFolder, new Set()), [
    { to: "src/main/java/api/t1.java", folder: "src/main/java/api" },
    { to: "src/main/java/api/t5.java", folder: "src/main/java/api" },
  ]);
});

test("Swift: a Package.swift made to be slow is read in a moment", async () => {
  const { readProjectConfig } = await import("../lib/project.ts");
  const ms = quickest(150, () => {
    const content = '.target(name: "a"'.repeat(55_000);
    return () => readProjectConfig([{ path: "Package.swift", content, bytes: content.length }]);
  });
  assert.ok(ms < 150, `took ${ms} ms`); // 0.57 s before
  const real = readProjectConfig([{ path: "Package.swift", content: `let package = Package(name: "Shop", targets: [\n.target(name: "Cart", dependencies: [.target(name: "Money"), "Tax"], path: "Code/Cart"),\n.target(name: "Money"),\n.testTarget(name: "CartTests")])`, bytes: 0 }]);
  assert.deepEqual([...real.swiftModules], [["Cart", "Code/Cart"], ["Money", "Sources/Money"], ["CartTests", "Tests/CartTests"]]);

  // A bracket in a comment or a string is only text, and mustn't hide the targets after it.
  const loose = readProjectConfig([{ path: "Package.swift", bytes: 0, content: `let package = Package(name: "App", targets: [
  .target(name: "Core", exclude: ["notes(old"]), // needs Foundation (for URL
  .target(name: "UI", path: "Code/UI"),
  .testTarget(name: "UITests", path: "Checks/UI"),
])` }]);
  assert.deepEqual([...loose.swiftModules], [["Core", "Sources/Core"], ["UI", "Code/UI"], ["UITests", "Checks/UI"]]);
});

test("Go: a module ending in /v4 is still called by its own name", async () => {
  const project = {
    "go.mod": "module github.com/acme/echo/v4\n",
    "echo.go": "package echo\nfunc NewServer() {}\n",
    "context.go": "package echo\ntype Context struct{}\n",
    "middleware/logger.go": 'package middleware\nimport "github.com/acme/echo/v4"\nfunc Logger(c echo.Context) { echo.NewServer() }\n',
  };
  assert.deepEqual(await roadsFrom("middleware/logger.go", project), ["~context.go", "~echo.go"]);

  // A folder that really is called v1 is the v1 package, as in Kubernetes' api/core/v1.
  const api = {
    "go.mod": "module github.com/acme/op\n",
    "api/v1/types.go": "package v1\ntype Foo struct{}\n",
    "api/v1/other.go": "package v1\ntype Bar struct{}\n",
    "main.go": 'package main\nimport "github.com/acme/op/api/v1"\nvar f v1.Foo\n',
  };
  assert.deepEqual(await roadsFrom("main.go", api), ["~api/v1/types.go"]);
});

test("JS: an import that climbs out of the repo leads nowhere, not to the top folder's index", async () => {
  const project = {
    "index.js": "export const top = 1",
    "src/a.js": "import x from '../../outside.js'\nimport y from '../../../shared'",
    "src/b.js": "import { top } from '..'",
  };
  assert.deepEqual(await roadsFrom("src/a.js", project), []);
  assert.deepEqual(await roadsFrom("src/b.js", project), ["index.js"], "this one really is the top folder");
});

test("Deno: a package imported by web address or registry is called by its name, not \"https:\"", async () => {
  const map = await mapOf({
    "main.ts": `import { join } from "https://deno.land/std@0.200.0/path/mod.ts";\nimport chalk from "npm:chalk@5";\nimport { parse } from "jsr:@std/yaml@1/parse";\nimport fs from "node:fs";`,
  });
  assert.deepEqual(map.files.find((f) => f.path === "main.ts")!.external, ["@std/yaml", "chalk", "deno.land", "node:fs"]);
});

test("a comment beside an import is no part of its name", async () => {
  const kt = "app/src/main/java/com/shop/", one = (name: string, text: string) => ({ [name]: text });
  const shop = {
    ...one(`${kt}data/Basket.kt`, "package com.shop.data\n\nclass Basket {\n  fun add() {}\n}\n"),
    ...one(`${kt}data/Price.kt`, "package com.shop.data\n\nclass Price {\n  fun sum() {}\n}\n"),
    // Kotlin's grammar takes the comment below the last import for a part of it.
    ...one(`${kt}ui/Below.kt`, "package com.shop.ui\n\nimport java.io.File\nimport com.shop.data.Basket\n\n/** Shows the basket, Price, and the sum. */\nclass Below {\n  fun show() {}\n}\n"),
    ...one(`${kt}ui/Beside.kt`, "package com.shop.ui\n\nimport com.shop.data.Basket // what people buy, and more\nimport com.shop.data.Price\n\n// Shows both, and nothing else.\nclass Beside {\n  fun show() {}\n}\n"),
  };
  const map = await mapOf(shop), file = (name: string) => map.files.find((f) => f.path === `${kt}ui/${name}.kt`)!;
  const roads = (from: string, { edges } = map) => edges.filter((e) => e.from === from).map((e) => e.to.split("/").at(-1)).sort();
  assert.deepEqual(roads(`${kt}ui/Below.kt`), ["Basket.kt"]);
  assert.deepEqual(roads(`${kt}ui/Beside.kt`), ["Basket.kt", "Price.kt"]);
  assert.deepEqual([file("Below").imports, file("Below").external, file("Beside").external], [["java.io.File", "com.shop.data.Basket"], ["java.io"], []]);

  // In other languages people write it inside a group.
  const scala = await mapOf({ "src/main/scala/shop/Page.scala": "package shop\n\nimport shop.data.{Basket, // what people buy, and more\n  Price}\n\nclass Page {}\n", "src/main/scala/shop/data/Basket.scala": "package shop.data\n\nclass Basket {}\n", "src/main/scala/shop/data/Price.scala": "package shop.data\n\nclass Price {}\n" });
  assert.deepEqual(scala.files.find((f) => f.path.endsWith("Page.scala"))!.imports, ["shop.data.Basket", "shop.data.Price"]);
  const rust = await mapOf({ "Cargo.toml": '[package]\nname = "shop"\n', "src/main.rs": "mod data;\nmod price;\nuse crate::{\n    // what people buy, and more\n    data::Basket,\n    price::Price, /* the sum */\n};\n\nfn main() {}\n", "src/data.rs": "pub struct Basket;\n", "src/price.rs": "pub struct Price;\n" });
  assert.deepEqual(rust.files.find((f) => f.path === "src/main.rs")!.imports.filter((name) => name.startsWith("crate")), ["crate::data::Basket", "crate::price::Price"]);
  const php = await mapOf({ "composer.json": '{"autoload":{"psr-4":{"App\\\\":"src/"}}}', "src/Page.php": "<?php\nnamespace App;\n\nuse App\\Data\\{\n  Basket, // what people buy, and more\n  Price # the sum\n};\n\nclass Page {}\n", "src/Data/Basket.php": "<?php\nnamespace App\\Data;\nclass Basket {}\n", "src/Data/Price.php": "<?php\nnamespace App\\Data;\nclass Price {}\n" });
  assert.deepEqual(roads("src/Page.php", php), ["Basket.php", "Price.php"]);
  const java = await mapOf({ "src/shop/Page.java": "package shop;\n\nimport shop.data.\n    Basket;\n\npublic class Page {}\n", "src/shop/data/Basket.java": "package shop.data;\n\npublic class Basket {}\n" });
  assert.deepEqual(java.files.find((f) => f.path.endsWith("Page.java"))!.imports, ["shop.data.Basket"]);

  const hostile = ["import a.b /*", "import a.b //", "use a::{ #", "import a.{ /* */"].map((start) => start + " /*#//".repeat(20_000));
  assert.ok(quickest(500, () => () => hostile.forEach(expandUse)) < 500);
});
