import assert from "node:assert/strict";
import { test } from "node:test";
import { folderEntries, levelsTo, makeWay, openFile, openFolder, withOpen, type OpenPlace } from "../lib/city/floors.ts";
import { planCity, sunkHeight } from "../lib/city/layout.ts";
import { distanceToCity, pick } from "../lib/city/picking.ts";
import { roadsOfBuilding } from "../lib/city/roads.ts";
import { mapOf } from "./helpers.ts";

const lines = (n: number) => "export const a = 1;\n".repeat(n);

async function shop() {
  const map = await mapOf({
    "app/page.tsx": `import { price } from "../lib/price";\nexport default function Page() { return price(); }\n${lines(30)}`,
    "app/layout.tsx": "export default function Layout() {}",
    "app/api/cart/route.ts": `import { price } from "../../../lib/price";\n${lines(200)}export function GET() {}`,
    "app/api/pay/route.ts": "export function POST() {}",
    "lib/price.ts": `export function price() {\n${"  // sum\n".repeat(40)}}\nexport class Basket {\n  add() {}\n}\n`,
    "lib/names.ts": "export const names = [];",
    "README.md": "# Shop",
  });
  return { map, plan: planCity(map) };
}

/** The floors must fill the building exactly, from the base to the roof. */
function checkStack({ floors, base, h }: OpenPlace) {
  let top = h;
  for (const f of floors) {
    assert.ok(Math.abs(f.y + f.h - top) < 1e-9, `${f.name} floats or overlaps`);
    top = f.y;
  }
  assert.ok(Math.abs(top - base) < 1e-9);
}

test("a folder opens into a building with one floor per file", async () => {
  const { plan } = await shop();
  const at = (path: string) => plan.districts.findIndex((d) => d.district.path === path);
  const app = openFolder(plan, at("app"));
  checkStack(app);
  // Two files are called route.ts, so their folder is part of the name.
  assert.deepEqual(app.floors.map((f) => f.name).sort(), ["api/cart/route.ts", "api/pay/route.ts", "layout.tsx", "page.tsx"]);
  const lib = openFolder(plan, at("lib"));
  assert.equal(lib.floors[0].name, "price.ts", "the file that others use most is at the top");
  assert.deepEqual(lib.floors[0].opens, { kind: "file", path: "lib/price.ts" });
});

test("a huge folder gets a limited number of floors, and says what's missing", async () => {
  const project: Record<string, string> = {};
  for (let i = 0; i < 90; i++) project[`src/part${i}.ts`] = lines(i + 1);
  const open = openFolder(planCity(await mapOf(project)), 0, 12);
  checkStack(open);
  assert.equal(open.floors.length, 12);
  assert.equal(open.floors[11].name, "and 79 more files");
  assert.ok(open.floors[0].h > open.floors[10].h, "more lines make a higher floor");
});

test("a file opens into its functions, in order, and a file without any stays closed", async () => {
  const { plan } = await shop();
  const price = openFile(plan, plan.byPath.get("lib/price.ts")!)!;
  checkStack(price);
  assert.deepEqual(price.floors.map((f) => f.name), ["price", "Basket", "add"]);
  assert.deepEqual(price.floors[0].opens, { kind: "code", from: 1, to: 42 });
  assert.equal(openFile(plan, plan.byPath.get("README.md")!), null);

  const twins = planCity(await mapOf({ "a.ts": "class Cart {\n  add() {}\n  clear() {}\n}\nclass List {\n  add() {}\n}" }));
  assert.deepEqual(openFile(twins, 0)!.floors.map((f) => f.name), ["Cart", "Cart.add", "clear", "List", "List.add"], "only names that are there twice get their class in front");

  const many = Array.from({ length: 50 }, (_, i) => `export function f${i}() {\n${"  // x\n".repeat(i === 30 ? 90 : 1)}}`).join("\n");
  const long = planCity(await mapOf({ "a.ts": many }));
  const open = openFile(long, 0, 10)!;
  assert.equal(open.floors.length, 10);
  assert.ok(open.floors.some((f) => f.name === "f30"), "the longest function is never left out");
  assert.equal(open.floors[9].name, "and 41 more pieces");
});

test("nothing that stays can hide the open building, and far buildings don't move", async () => {
  const project: Record<string, string> = {};
  for (const folder of ["a", "b", "c", "d", "e", "f"]) for (let i = 0; i < 20; i++) project[`${folder}/f${i}.ts`] = `${lines(i * 60)}export function f() {}`;
  const plan = planCity(await mapOf(project));
  const open = openFolder(plan, 0);
  const aside = makeWay(plan, open);
  for (const i of plan.districts[0].buildings) assert.equal(aside.get(i), 2);
  for (const b of plan.buildings) {
    const overlaps = Math.abs(b.x - open.x) < (b.w + open.w) / 2 && Math.abs(b.z - open.z) < (b.d + open.d) / 2;
    if (overlaps) assert.equal(aside.get(b.index), 2);
  }
  assert.ok(plan.buildings.some((b) => !aside.has(b.index)), "the rest of the skyline stays");
  assert.ok([...aside.values()].includes(1));
});

test("the mouse finds the floor it points at", async () => {
  const { plan } = await shop();
  const open = openFolder(plan, plan.districts.findIndex((d) => d.district.path === "app"));
  const aside = makeWay(plan, open);
  const height = (b: { index: number; h: number }) => (aside.get(b.index) === 2 ? 0 : aside.has(b.index) ? sunkHeight(b.h) : b.h);
  open.floors.forEach((f, i) => {
    const ray = { origin: { x: open.x, y: f.y + f.h / 2 + 0.16, z: open.z + 50 }, direction: { x: 0, y: 0, z: -1 } };
    const hit = pick(plan, ray, false, height, open);
    // Low floors can be behind a building that only sank. Then that building is what you point at.
    if (hit?.kind === "floor") assert.equal(hit.index, i);
    else assert.ok(f.y < 4);
  });
  const above = { origin: { x: open.x, y: 90, z: open.z }, direction: { x: 0, y: -1, z: 0 } };
  assert.deepEqual(pick(plan, above, false, height, open), { kind: "floor", index: 0 });
});

test("the roads of an opened file start at its new roof", async () => {
  const { map, plan } = await shop();
  const index = plan.byPath.get("lib/price.ts")!;
  const open = openFile(plan, index)!;
  const roads = roadsOfBuilding(withOpen(plan, open), map.edges, "lib/price.ts");
  assert.equal(roads.length, 2);
  for (const r of roads) assert.equal(r.to.y, open.h);
  assert.equal(plan.buildings[index].h, planCity(map).buildings[index].h, "the plan itself doesn't change");
});

test("zooming in stops at the first wall or street, never behind it", async () => {
  const { plan } = await shop();
  const b = plan.buildings.reduce((a, c) => (c.h > a.h ? c : a));
  const down = { x: 0, y: -1, z: 0 };
  assert.ok(Math.abs(distanceToCity(plan, { origin: { x: b.x, y: 50, z: b.z }, direction: down }) - (50 - b.h - 0.16)) < 1e-6, "a roof");
  assert.ok(Math.abs(distanceToCity(plan, { origin: { x: 900, y: 50, z: 0 }, direction: down }) - 49.84) < 1e-6, "the ground");
  assert.equal(distanceToCity(plan, { origin: { x: 0, y: 50, z: 0 }, direction: { x: 0, y: 1, z: 0 } }), Infinity, "the sky");
});

test("a folder that's too big for one building gets a floor per subfolder, which opens in turn", async () => {
  const project: Record<string, string> = { "src/shop/main.ts": lines(5), "src/shop/one/only.ts": lines(3) };
  for (let i = 0; i < 14; i++) project[`src/shop/parts/deep/p${i}.ts`] = lines(i + 1);
  for (let i = 0; i < 5; i++) project[`src/shop/ui/u${i}.tsx`] = lines(i + 1);
  const plan = planCity(await mapOf(project));
  const at = plan.districts.findIndex((d) => d.district.path === "src");
  assert.ok(at >= 0, plan.districts.map((d) => d.district.path).join());

  const open = openFolder(plan, at, 10);
  checkStack(open);
  // "parts" holds nothing but "deep", and "one" holds a single file, so neither needs a floor of its own.
  assert.deepEqual(open.floors.map((f) => `${f.name} ${f.detail}`), ["shop/parts/deep/ 14 files", "shop/ui/ 5 files", "shop/main.ts 5 lines", "shop/one/only.ts 3 lines"]);
  assert.deepEqual(open.floors[0].opens, { kind: "folder", path: "src/shop/parts/deep" });

  const deep = openFolder(plan, at, 10, "src/shop/parts/deep");
  checkStack(deep);
  assert.equal(deep.floors.length, 10);
  assert.equal(deep.floors[9].name, "and 5 more files");
  assert.equal(folderEntries(plan, at, 30).length, 21, "with enough room every file gets its own floor");

  assert.deepEqual(levelsTo(plan, at, "src/shop/parts/deep/p3.ts", 10), ["src", "src/shop/parts/deep"]);
  assert.deepEqual(levelsTo(plan, at, "src/shop/ui", 10), ["src", "src/shop/ui"]);
  assert.deepEqual(levelsTo(plan, at, "src/shop/main.ts", 10), ["src"]);
  assert.deepEqual(levelsTo(plan, at, "src/shop/parts/deep/p3.ts", 30), ["src"]);
});
