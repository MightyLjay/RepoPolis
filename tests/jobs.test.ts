// What the files of most small web projects are for: routers, stores, styles, settings. Their names alone often say too little.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf } from "./helpers.ts";

const express = 'const express = require("express");\n';
const site = {
  "backend/server.js": 'const app = require("./app");\napp.listen(5000);\n',
  "backend/app.js": `${express}const app = express();\napp.use("/orders", require("./routers/orderRouter"));\napp.use("/users", require("./users/user.controller"));\nmodule.exports = app;\n`,
  "backend/routers/orderRouter.js": `${express}const limit = require("../middlewares/rateLimiter");\nconst router = express.Router();\nrouter.get("/", limit, (req, res) => res.json(require("../schemas/orders")));\nmodule.exports = router;\n`,
  "backend/users/user.controller.js": `${express}const check = require("../validations/user.validation");\nconst router = express.Router();\nrouter.post("/", (req, res) => res.json(check));\nmodule.exports = router;\n`,
  "backend/middlewares/rateLimiter.js": 'module.exports = require("express-rate-limit")({ max: 20 });\n',
  "backend/validations/user.validation.js": 'const Joi = require("joi");\nmodule.exports = { name: Joi.string() };\n',
  "backend/schemas/orders.js": 'module.exports = require("mongoose").model("order", {});\n',
  "backend/seeder.js": 'const products = require("./data/products");\nconsole.log(products);\n',
  "backend/data/products.js": 'module.exports = [{ name: "Phone", price: 20 }];\n',
  "frontend/src/store.js": 'import { createStore } from "redux";\nimport reducer from "./reducers/posts";\nexport default createStore(reducer);\n',
  "frontend/src/reducers/posts.js": 'import * as types from "../actions/types";\nexport default (posts = [], action) => (action.type === types.ADD ? [...posts, action.payload] : posts);\n',
  "frontend/src/actions/types.js": 'export const ADD = "ADD";\n',
  "frontend/src/utils.js": 'export const prices = [1, 2, 3];\n',
  "frontend/src/theme.js": 'export default { colour: "green" };\n',
  "frontend/src/Form/styles.js": 'import { makeStyles } from "@material-ui/core/styles";\nexport default makeStyles(() => ({ root: {} }));\n',
  "frontend/src/Form/Form.js": 'import useStyles from "./styles";\nexport const Form = () => useStyles();\n',
  "frontend/src/types/gemoji.d.ts": 'declare module "gemoji";\n',
  "frontend/src/app.d.ts": "export {};\n",
  "frontend/src/app.config.ts": "export default defineAppConfig({ title: 'Shop' });\n",
};

test("the files of a small web project say what their job is", async () => {
  const purposes = purposesOf(await mapOf(site)), says = (path: string) => purposes.get(path)!.text;
  const expected: Partial<Record<keyof typeof site, string>> = {
    "backend/app.js": "Puts the server together. It leads to orderRouter.js and user.controller.js.",
    "backend/routers/orderRouter.js": "Says which address leads to which code: order. It leads to rateLimiter.js and orders.js.",
    "backend/users/user.controller.js": "Answers requests to the server: user. It leads to user.validation.js.",
    "backend/middlewares/rateLimiter.js": "Runs before a request is answered: rate limiter.",
    "backend/validations/user.validation.js": "Says which input is allowed: user.",
    "backend/schemas/orders.js": "Describes what the data looks like: orders.",
    "backend/data/products.js": "Holds data that's written in the code: products.",
    "frontend/src/store.js": "Keeps what the app remembers. It leads to posts.js.",
    "frontend/src/reducers/posts.js": "Keeps what the app remembers: posts. It leads to types.js.",
    "frontend/src/actions/types.js": "Holds fixed values: action types.",
    "frontend/src/utils.js": "Small things that other files share.",
    "frontend/src/theme.js": "Says which colours, fonts and sizes the app uses.",
    "frontend/src/Form/styles.js": "Says how things look: form.",
    "frontend/src/types/gemoji.d.ts": "Tells TypeScript what other code looks like: gemoji.",
    "frontend/src/app.d.ts": "Tells TypeScript what other code looks like.",
    "frontend/src/app.config.ts": "Settings: app.",
  };
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((path) => [path, says(path)])), expected);
});

test("a name that can mean something else isn't enough", async () => {
  const purposes = purposesOf(await mapOf({
    // AngularJS and Stimulus have controllers too, and they run in the browser.
    "site/controllers/cart.js": 'angular.module("shop").controller("cart", ["$scope", ($scope) => {}]);\n',
    "site/controllers/hello_controller.js": 'import { Controller } from "@hotwired/stimulus";\nexport default class extends Controller {}\n',
    "site/store.js": 'document.title = "Our book store";\n',
    "site/middleware/always.js": "export default 1;\n",
    "site/app.js": 'import { run } from "./run";\nrun();\n',
    "site/main.js": 'import "./app";\n',
    "site/run.js": "export function run() {}\n",
    "scripts/remove-test-data.js": 'console.log("removed");\n',
  }));
  for (const path of ["site/controllers/cart.js", "site/controllers/hello_controller.js", "site/store.js", "site/middleware/always.js", "site/app.js", "scripts/remove-test-data.js"]) {
    assert.doesNotMatch(purposes.get(path)!.text, /server|request|remembers|written in the code/, path);
  }
});

test("an answer says the same about such a file", async () => {
  const { stops } = answerBySearch(await mapOf(site), "How are orders paid?");
  assert.match(stops.find((s) => s.path === "backend/routers/orderRouter.js")!.caption, /It says which address leads to which code: order\. /);
});
