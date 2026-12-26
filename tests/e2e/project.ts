// A small made-up project, for the browser tests. The pretend GitHub serves it under any name, and the folder
// tests write it to a real folder.

export const COMMIT = "c".repeat(40);

/** One red dot. */
const LOGO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");

export const SHOP: Record<string, string | Buffer> = {
  "README.md": "# Corner shop\n\nSells bread, and takes cards.\n\n![Logo](images/logo.png)\n",
  "package.json": '{ "name": "corner-shop", "type": "module" }\n',
  "images/logo.png": LOGO,
  "src/index.js": 'import { openShop } from "./shop.js";\n\nopenShop();\n',
  "src/shop.js": [
    'import { addToCart } from "./cart/cart.js";',
    'import { pay } from "./checkout/pay.js";',
    "",
    "export function openShop() {",
    '  addToCart("bread");',
    '  pay("card");',
    "}",
    "",
  ].join("\n"),
  "src/cart/cart.js": [
    "const items = [];",
    "",
    "export function addToCart(item) {",
    "  items.push(item);",
    "}",
    "",
    "export function emptyCart() {",
    "  items.length = 0;",
    "}",
    "",
  ].join("\n"),
  "src/checkout/pay.js": [
    'import Stripe from "stripe";',
    'import { emptyCart } from "../cart/cart.js";',
    "",
    "export function pay(card) {",
    "  new Stripe().charge(card);",
    "  emptyCart();",
    "}",
    "",
  ].join("\n"),
  "tests/pay.test.js": 'import { pay } from "../src/checkout/pay.js";\n\npay("test card");\n',
};
