import assert from "node:assert/strict";
import { test } from "node:test";
import { mapOf, roadsFrom } from "./helpers.ts";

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

test("a website's missing files are listed as broken, and only those", async () => {
  const map = await mapOf({
    "index.html": `<a href="gone.html">x</a><a href="about.html">y</a><img src="https://x.com/a.png"><img src="{{ logo }}.png"><a href="/api/data">z</a>`,
    "about.html": "",
  });
  assert.deepEqual(map.files.find((f) => f.path === "index.html")!.broken, ["gone.html"]);
});
