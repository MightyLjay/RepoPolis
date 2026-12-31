import assert from "node:assert/strict";
import { test } from "node:test";
import { buildingShot, cityShot, cornersOf, frame, stopsShot, type Shot } from "../lib/city/framing.ts";
import { planCity, type CityPlan } from "../lib/city/layout.ts";
import { allRoads, arch, highways, roadsOfBuilding } from "../lib/city/roads.ts";
import { districtSigns, placeStops, shortPath, touches } from "../lib/city/signs.ts";
import { treemap, type Rect } from "../lib/city/treemap.ts";
import { mapOf } from "./helpers.ts";

const areaOf = (r: Rect) => r.w * r.d;
const overlap = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 1e-6;

function noneOverlap(rects: Rect[]) {
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!overlap(rects[i], rects[j]), `${i} and ${j} overlap`);
}

test("the treemap gives each weight its share, without overlaps or long thin shapes", () => {
  const weights = [60, 1, 22, 9, 3, 3, 1, 1, 40, 12];
  const area = { x: -5, z: -3, w: 10, d: 6 };
  const rects = treemap(weights, area);
  const total = weights.reduce((a, b) => a + b, 0);
  rects.forEach((r, i) => assert.ok(Math.abs(areaOf(r) - (60 * weights[i]) / total) < 1e-6));
  noneOverlap(rects);
  for (const r of rects) assert.ok(Math.max(r.w / r.d, r.d / r.w) < 4);
});

async function sampleCity(): Promise<CityPlan> {
  const project: Record<string, string> = { "README.md": "# Hi", "package.json": "{}", "public/logo.png": "" };
  for (const folder of ["src/api", "src/ui", "tests", "docs"]) {
    for (let i = 0; i < 25; i++) project[`${folder}/file${i}.ts`] = `import "../api/file0";\n${"export const a = 1;\n".repeat(i * 12)}export function f() {}\nexport function g() {}`;
  }
  return planCity(await mapOf(project));
}

test("every file gets a building on its own district's pavement, and none overlap", async () => {
  const plan = await sampleCity();
  assert.equal(plan.buildings.length, 103);
  const footprint = (b: (typeof plan.buildings)[number]) => ({ x: b.x - b.w / 2, z: b.z - b.d / 2, w: b.w, d: b.d });
  noneOverlap(plan.buildings.map(footprint));
  noneOverlap(plan.districts.map((d) => d.rect));
  for (const b of plan.buildings) {
    const { rect } = plan.districts[b.district];
    const f = footprint(b);
    assert.ok(f.x >= rect.x && f.z >= rect.z && f.x + f.w <= rect.x + rect.w && f.z + f.d <= rect.z + rect.d, b.file.path);
    assert.ok(b.w >= 0.5 && b.d >= 0.5);
  }
});

test("more lines make a taller building, and more users a wider one", async () => {
  const plan = await sampleCity();
  const at = (path: string) => plan.buildings[plan.byPath.get(path)!];
  assert.ok(at("docs/file24.ts").h > at("docs/file3.ts").h);
  const used = at("src/api/file0.ts"), unused = at("src/api/file1.ts");
  assert.ok(used.file.importedBy > 20 && used.w * used.d > unused.w * unused.d);
  assert.equal(at("public/logo.png").kind, "kiosk");
  assert.equal(at("README.md").kind, "house");
  assert.equal(at("docs/file24.ts").rows, 2); // f and g
});

test("highways bundle the roads between two districts", async () => {
  const map = await mapOf({ "a/x.ts": `import "../b/one"; import "../b/two"`, "a/y.ts": `import "../b/one"`, "b/one.ts": "", "b/two.ts": `import "./one"` });
  const plan = planCity(map);
  const roads = highways(plan, map.edges);
  assert.deepEqual(roads.map((r) => r.count), [3]); // the road inside b isn't a highway
  assert.equal(roadsOfBuilding(plan, map.edges, "b/one.ts").length, 3);
  assert.equal(allRoads(plan, map.edges).length, 4);
});

test("an arch starts and ends on the roofs and clears both buildings", () => {
  const points = arch({ from: { x: 0, y: 5, z: 0 }, to: { x: 10, y: 2, z: 4 }, type: "import", estimated: false, count: 1 }, 16);
  assert.deepEqual(points[0], { x: 0, y: 5, z: 0 });
  assert.ok(Math.abs(points[16].x - 10) < 1e-9 && Math.abs(points[16].y - 2) < 1e-9);
  assert.ok(Math.max(...points.map((p) => p.y)) > 6);
});

test("an empty folder or a single file still makes a city", async () => {
  assert.equal(planCity(await mapOf({})).buildings.length, 0);
  const one = planCity(await mapOf({ "a.ts": "export {}" }));
  assert.ok(one.radius > 0 && one.buildings[0].w > 0.5);
});

test("the camera stands exactly far enough back to show every point", () => {
  const points = [{ x: -20, y: 0, z: -9 }, { x: 14, y: 0, z: 11 }, { x: -18, y: 30, z: 4 }, { x: 9, y: 3, z: -12 }];
  for (const turn of [0, 0.62, 2.5, -2]) {
    const tilt = 0.9, tanX = 0.5, tanY = 0.3;
    const { target, distance } = frame(points, turn, tilt, tanX, tanY);
    const back = { x: Math.sin(turn) * Math.sin(tilt), y: Math.cos(tilt), z: Math.cos(turn) * Math.sin(tilt) };
    const edges = points.map((p) => {
      const q = { x: p.x - target.x, y: p.y - target.y, z: p.z - target.z };
      const away = distance - (q.x * back.x + q.y * back.y + q.z * back.z);
      const across = q.x * Math.cos(turn) - q.z * Math.sin(turn);
      const up = -q.x * Math.sin(turn) * Math.cos(tilt) + q.y * Math.sin(tilt) - q.z * Math.cos(turn) * Math.cos(tilt);
      return Math.max(Math.abs(across) / (away * tanX), Math.abs(up) / (away * tanY)); // 1 = on the edge of the screen
    });
    assert.ok(Math.max(...edges) <= 1 + 1e-9, `turn ${turn}: ${Math.max(...edges)}`);
    assert.ok(Math.max(...edges) > 0.98, "no needless empty space");
  }
});

// Tall and short buildings in several folders: a city as big as a real project's, so many stand far from its middle.
const bigCity = async () => {
  const project: Record<string, string> = {};
  for (let i = 0; i < 150; i++) project[`${["src", "api", "web/pages", "lib/util", "docs", "app/staff"][i % 6]}/f${i}.ts`] = "export const a = 1;\n".repeat(i % 9 === 0 ? 1500 : 10 + (i % 40) * 9);
  return planCity(await mapOf(project));
};
const fieldOfView = 38;

/** Where a point lands, in pixels from the top left of the free part of the screen. Its middle is where the camera looks. */
const landing = ({ target, distance, turn, tilt }: Shot & { turn: number; tilt: number }, screen: { w: number; h: number; height: number }) => {
  const pixels = screen.height / 2 / Math.tan((fieldOfView / 2) * (Math.PI / 180));
  return (p: { x: number; y: number; z: number }) => {
    const q = { x: p.x - target.x, y: p.y - target.y, z: p.z - target.z };
    const away = distance - (q.x * Math.sin(turn) * Math.sin(tilt) + q.y * Math.cos(tilt) + q.z * Math.cos(turn) * Math.sin(tilt));
    const across = q.x * Math.cos(turn) - q.z * Math.sin(turn);
    const up = -q.x * Math.sin(turn) * Math.cos(tilt) + q.y * Math.sin(tilt) - q.z * Math.cos(turn) * Math.cos(tilt);
    return { x: screen.w / 2 + (across / away) * pixels, y: screen.h / 2 - (up / away) * pixels };
  };
};

test("the first view shows the signs of all folders, also in a project with a few small files", async () => {
  const few = { "README.md": "# Hi\n", "index.html": "<p>Hi</p>\n", "styles.css": "p { color: red }\n" };
  const projects = { "one file": await mapOf({ "README.md": "# Hi\n" }), "three files": await mapOf(few), "a few folders": await mapOf({ ...few, "docs/a.md": "# A\n", "docs/b.md": "# B\n", "src/a.ts": "export {};\n", "src/b.ts": "export {};\n" }) };
  const cities = [...Object.entries(projects).map(([name, map]) => [name, planCity(map)] as const), ["a big project", await bigCity()] as const];
  // A laptop, a big screen, a phone, a small phone and a phone on its side.
  for (const [w, h] of [[1366, 704], [1920, 1016], [412, 732], [320, 460], [863, 311]]) {
    const screen = { w, h, height: h };
    for (const [name, plan] of cities) {
      const onScreen = landing(cityShot(plan, { ...screen, fieldOfView }), screen);
      for (const sign of districtSigns(plan, {})) {
        const { x, y } = onScreen(sign);
        assert.ok(y - 58 >= 0 && y <= h && x >= 0 && x <= w, `the sign "${sign.text}" of ${name} is cut off on a ${w}x${h} screen (its top is at ${Math.round(y - 58)})`);
      }
    }
  }
});

test("visiting a building keeps it and its sign in the free part of the screen, wherever it stands", async () => {
  const plan = await bigCity();
  // A laptop with the answer panel and the tour bar open, a big screen, and a narrow window. Then the tour on a small phone
  // and on a phone on its side, with the longest caption.
  for (const screen of [{ w: 620, h: 514, height: 704 }, { w: 1516, h: 826, height: 1016 }, { w: 300, h: 560, height: 760 }, { w: 320, h: 160, height: 460 }, { w: 459, h: 125, height: 311 }]) {
    for (const b of plan.buildings) {
      for (const now of [0, 0.62, 2, -2.5]) {
        const onScreen = landing(buildingShot(plan, b.index, now, { ...screen, fieldOfView }, (x) => x.h), screen);
        const sign = onScreen({ x: b.x, y: b.h + 1, z: b.z }); // where explorer.tsx puts a stop's sign
        const where = `${b.file.path} on a ${screen.w}x${screen.h} screen, from ${now}`;
        assert.ok(sign.y - 38 >= 0, `the sign of ${where} is cut off at the top (${Math.round(sign.y - 38)}px)`);
        for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
          const foot = onScreen({ x: b.x + sx * b.w, y: 0, z: b.z + sz * b.d });
          assert.ok(foot.y <= screen.h && foot.x >= 0 && foot.x <= screen.w, `the foot of ${where} is off the screen`);
        }
      }
    }
  }
});

test("turning the camera walks around what it shows, wherever that stands in the city", async () => {
  const plan = await bigCity();
  const screen = { w: 962, h: 704, height: 704, fieldOfView };
  const half = Math.tan((fieldOfView / 2) * (Math.PI / 180)) * 0.9;
  const middleOf = (list: { x: number; z: number }[]) => ({ x: list.reduce((sum, b) => sum + b.x, 0) / list.length, y: 0, z: list.reduce((sum, b) => sum + b.z, 0) / list.length });
  const staysInSight = (shot: Shot & { turn: number; tilt: number }, middle: { x: number; y: number; z: number }, what: string) => {
    for (let step = 0; step < 8; step++) {
      const { x, y } = landing({ ...shot, turn: shot.turn + (step * Math.PI) / 4 }, screen)(middle);
      assert.ok(x > screen.w * 0.2 && x < screen.w * 0.8 && y > 0 && y < screen.h, `${what} is at ${Math.round(x)}, ${Math.round(y)} after ${step} turns`);
    }
  };
  for (const b of plan.buildings) {
    staysInSight(buildingShot(plan, b.index, 0.62, screen, (x) => x.h), { x: b.x, y: b.h / 2, z: b.z }, b.file.path);
    const near = [b, plan.buildings[(b.index + 1) % plan.buildings.length]];
    staysInSight(stopsShot(plan, near.map(({ index }, i) => ({ index, sign: `${i + 1}. f.ts` })), 0.62, screen, (x) => x.h), middleOf(near), `the answer with ${b.file.path}`);
    const open = { ...b, w: 9, d: 9, h: 8 }; // as big as an open building
    staysInSight({ ...frame(cornersOf([open]), 0.62, 1.14, half * (screen.w / screen.height), half), turn: 0.62, tilt: 1.14 }, { x: b.x, y: 4, z: b.z }, `the open ${b.file.path}`);
  }
});

test("an answer shows all its stops with their whole signs, on a laptop and on a big screen", async () => {
  const plan = await bigCity();
  // How wide each sign was in Chrome, in pixels, with the number in front.
  const widths = { "The request form": 144, "The local saver": 135, "The server gate": 137, "The coordinator board": 183 };
  const titles = Object.keys(widths) as (keyof typeof widths)[];
  // 1366 pixels wide with the answer beside it, and a big screen.
  for (const screen of [{ w: 962, h: 704, height: 704 }, { w: 1516, h: 1016, height: 1016 }]) {
    for (let first = 0; first < plan.buildings.length; first += 3) {
      const stops = titles.map((title, i) => ({ index: (first + i * 37) % plan.buildings.length, sign: `${i + 1}. ${title}` }));
      const onScreen = landing(stopsShot(plan, stops, 0.62, { ...screen, fieldOfView }, (b) => b.h), screen);
      stops.forEach(({ index, sign }, i) => {
        const b = plan.buildings[index];
        const at = onScreen({ x: b.x, y: b.h + 1, z: b.z });
        const where = `"${sign}" with stops from ${first} on a ${screen.w}x${screen.h} screen`;
        assert.ok(at.x - widths[titles[i]] / 2 >= 0 && at.x + widths[titles[i]] / 2 <= screen.w, `${where} is cut off at the side (middle at ${Math.round(at.x)})`);
        assert.ok(at.y - 38 >= 0, `${where} is cut off at the top (${Math.round(at.y - 38)}px)`);
      });
    }
  }
});

test("on a phone an answer keeps the city big, and every sign on the screen is whole", async () => {
  const plan = await bigCity();
  const names = ["StaffDashboard.tsx", "staff.ts", "DashboardMap.tsx", "staff-help.ts", "useHelpRequests.ts", "help.ts"];
  let numbers = 0, whole = 0, all = 0; // before stops could show only a number, 57% had a sign
  // With the answer below, a small phone, and a phone on its side with the answer beside it.
  for (const screen of [{ w: 412, h: 330, height: 732 }, { w: 320, h: 260, height: 460 }, { w: 430, h: 363, height: 363 }]) {
    for (let first = 0; first < plan.buildings.length; first += 3) {
      const stops = names.map((name, i) => ({ index: (first + i * 37) % plan.buildings.length, sign: `${i + 1}. ${name}` }));
      const shot = stopsShot(plan, stops, 0.62, { ...screen, fieldOfView }, (b) => b.h);
      const where = `stops from ${first} on a ${screen.w}x${screen.h} screen`;

      const half = Math.tan((fieldOfView / 2) * (Math.PI / 180)) * 0.9;
      const city = frame(cornersOf(plan.buildings), shot.turn, shot.tilt, half * (screen.w / screen.height), half * (screen.h / screen.height)).distance;
      assert.ok(shot.distance < city * 1.25, `${where}: the camera is ${(shot.distance / city).toFixed(2)} times as far away as for the whole city`);

      const onScreen = landing(shot, screen);
      const points = stops.map(({ index, sign }, i) => {
        const b = plan.buildings[index];
        return { ...onScreen({ x: b.x, y: b.h + 1, z: b.z }), text: sign, short: String(i + 1) };
      });
      for (const p of points) assert.ok(p.x >= 0 && p.x <= screen.w && p.y - 38 >= 0 && p.y <= screen.h, `${where}: stop ${p.short} is off the screen`);
      const signs = placeStops(points, 0, screen.w).flatMap((s) => s ?? []);
      for (const { box } of signs) assert.ok(box.l >= 0 && box.r <= screen.w, `${where}: a sign is cut off`);
      signs.forEach((a, i) => signs.slice(i + 1).forEach((b) => assert.ok(!touches(a.box, b.box), `${where}: two signs overlap`)));
      all += names.length;
      numbers += signs.length;
      whole += signs.filter((s) => s.whole).length;
    }
  }
  assert.ok(numbers / all > 0.995, `only ${numbers} of ${all} stops have a sign`);
  assert.ok(whole / all > 0.4, `only ${whole} of ${all} stops have their name on it`);
});

test("a stop's sign gives its number before another stop gets its whole name", () => {
  const stop = (x: number, y: number, n: number) => ({ x, y, text: `${n}. DashboardMap.tsx`, short: String(n) });
  const show = (...stops: ReturnType<typeof stop>[]) => placeStops(stops, 0, 400).map((s) => (s ? (s.whole ? "name" : "number") : "nothing"));
  assert.deepEqual(show(stop(200, 100, 1), stop(200, 300, 2)), ["name", "name"]); // room enough
  assert.deepEqual(show(stop(200, 100, 1), stop(250, 100, 2)), ["number", "number"]); // side by side
  assert.deepEqual(show(stop(200, 100, 1), stop(228, 100, 2), stop(20, 300, 3)), ["number", "number", "name"]); // too close for two numbers, so they move apart
  const [low, high] = placeStops([stop(200, 100, 1), stop(205, 104, 2)], 0, 400); // one behind the other
  assert.ok(low!.up === 0 && high!.up > 0 && high!.box.b <= low!.box.t, "the second one stands above the first");
  for (const placed of [low!, high!]) assert.ok(placed.box.l < 200 && placed.box.r > 205, "over its own roof");
  for (const s of placeStops([stop(200, 40, 1), stop(200, 40, 2)], 0, 400)) assert.ok(s && s.box.t >= 0, "no higher than the top of the screen");
  assert.deepEqual(placeStops([stop(200, 40, 1), stop(200, 40, 2)], 0, 400, [], 60).map((s) => !!s), [true, false], "nor lower than the bottom of the picture");
  // With no room above, the second one hangs below the first, in front of its own building and beside the roof of the first.
  const [upper, under] = placeStops([stop(200, 40, 1), stop(212, 45, 2)], 0, 400);
  assert.ok(under!.box.t >= upper!.box.b && under!.up < 0 && under!.box.l >= 208 && under!.box.l < 213, "hangs lower");
  const [top] = placeStops([stop(200, 12, 1)], 0, 400);
  assert.ok(top!.whole && top!.box.t === 0 && top!.up < 0, "hangs lower at the top of the screen");
  const [edge] = placeStops([stop(3, 100, 1)], 0, 400);
  assert.ok(edge!.whole && edge!.box.l === 0, "moves inwards at the side of the screen");
  assert.deepEqual(placeStops([stop(200, 100, 1)], 0, 400, [{ l: 0, r: 400, t: 0, b: 400 }]), [null], "keeps off what's already there");
});

test("signs of stops that stand close together never overlap, and one that hangs lower covers no other stop's roof", () => {
  const w = 360, h = 250;
  let seed = 7, all = 0, without = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same crowds every time
  const near = (middle: number, least: number, most: number) => Math.max(least, Math.min(most, middle + (random() - 0.5) * 110));
  for (let crowd = 0; crowd < 1000; crowd++) {
    const x = 60 + random() * 240, y = 50 + random() * 120;
    const stops = [1, 2, 3, 4, 5, 6].map((n) => ({ x: near(x, 5, w - 5), y: near(y, 20, h - 5), text: `${n}. DashboardMap.tsx`, short: String(n) }));
    const placed = placeStops(stops, 0, w, [], h), boxes = placed.flatMap((s) => s?.box ?? []);
    placed.forEach((sign, i) => {
      if (!sign || sign.up >= Math.min(0, stops[i].y - 38)) return;
      stops.forEach(({ x, y }, k) => k === i || assert.ok(!touches(sign.box, { l: x - 5, r: x + 5, t: y, b: y + 10 }), `crowd ${crowd}: stop ${i + 1} hangs in front of stop ${k + 1}`));
    });
    all += stops.length;
    without += stops.length - boxes.length;
    for (const box of boxes) assert.ok(box.l >= 0 && box.r <= w && box.t >= 0 && box.b <= h, `crowd ${crowd}: a sign is cut off`);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(!touches(a, b), `crowd ${crowd}: two signs overlap`)));
  }
  assert.ok(without / all < 0.08, `${without} of ${all} stops have no sign`);
});

test("a name that's too long for its sign is cut between two words", () => {
  assert.equal(shortPath("source/core/Ky.ts", 30), "source/core/Ky.ts");
  assert.equal(shortPath("compiler/packages/plugin/src/fixtures"), "compiler/…/src/fixtures");
  assert.equal(shortPath("03.05-Hierarchical-Indexing.ipynb", 30), "…Hierarchical-Indexing.ipynb");
  assert.equal(shortPath("AVeryLongFileNameForTestingTheLayout.js", 30), "…NameForTestingTheLayout.js");
  // One endless word has no such place.
  assert.equal(shortPath(`${"a".repeat(40)}.ts`, 30), `…${"a".repeat(26)}.ts`);
});

test("a project's own code gets its signs before its tests, examples and documents", async () => {
  const many = (folder: string, count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${folder}/part${i}.js`, "export const one = 1;\n".repeat(40)]));
  const plan = planCity(await mapOf({ ...many("tests", 60), ...many("examples/shop", 30), ...many("docs/pages", 40), ...many(".github/scripts", 20), ...many("lib", 4), ...many("src/api", 12), "assets/notes.txt": "one", "index.js": "export const all = 1;\n",
    ...Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`setting${i}.json`, "{\n}\n".repeat(40)])) }));
  const folders = districtSigns(plan, {}).sort((a, b) => b.priority - a.priority).map((s) => s.key.slice(2).split("/")[0]);
  assert.deepEqual(folders.slice(0, 3), ["src", "lib", "(root)"], "its code, the folder with the most of it first");
  assert.equal(folders[3], "tests", "and then the rest, the biggest first");
});
