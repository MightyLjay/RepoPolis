import assert from "node:assert/strict";
import { test } from "node:test";
import { hasFirstTour, highlightsTour } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { starterOf } from "../lib/starter-readmes.ts";
import { mapOf, quickest } from "./helpers.ts";

const shop = { name: "my-shop", owner: "kim" };
const NEXT = `This is a [Next.js](https://nextjs.org) project bootstrapped with [\`create-next-app\`](https://nextjs.org/docs).

## Getting Started

First, run the development server:

\`\`\`bash
npm run dev
# or
yarn dev
\`\`\`

## Learn More

Take a look at the documentation.

## Deploy on Vercel

Use the Vercel Platform.
`;
const VITE = "# React + Vite\n\nThis template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.\n\n## Expanding the ESLint configuration\n\nUse TypeScript.\n";
const STARTERS: [string, string][] = [
  ["Next.js", NEXT], ["Next.js", `# My shop\n\n${NEXT}`], ["Vite", VITE],
  ["Vite", "# shop-front\n\nThis template should help get you started developing with Vue 3 in Vite.\n\n## Recommended IDE Setup\n\nVS Code.\n\n## Project Setup\n\n```sh\nnpm install\n```\n\n### Compile and Hot-Reload for Development\n"],
  ["Create React App", "# Getting Started with Create React App\n\nThis project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).\n\n## Available Scripts\n\n### `npm start`\n\nRuns the app.\n\n### `npm run build` fails to minify\n\nRead this.\n"],
  ["Angular", "# MyShop\r\n\r\nThis project was generated with [Angular CLI](https://github.com/angular/angular-cli) version 15.0.0.\r\n\r\n## Development server\r\n\r\nRun `ng serve`.\r\n\r\n## Further help\r\n"],
  ["Flutter", "# my_shop\n\nA new Flutter project.\n\n## Getting Started\n\nThis project is a starting point for a Flutter application.\n"],
  ["Laravel", '<p align="center"><a href="https://laravel.com"><img src="logo.svg"></a></p>\n\n## About Laravel\n\nLaravel is a web application framework with expressive, elegant syntax. We believe it.\n\n## Security Vulnerabilities\n\nWrite to us.\n\n## License\n'],
  ["CodeIgniter", "###################\nWhat is CodeIgniter\n###################\n\nCodeIgniter is an Application Development Framework - a toolkit - for people\nwho build web sites using PHP.\n\n*******************\nServer Requirements\n*******************\n\nPHP version 5.6.\n"],
  ["CodeIgniter", "# CodeIgniter 4 Application Starter\n\n## What is CodeIgniter?\n\nCodeIgniter is a PHP full-stack web framework that is light, fast, flexible and secure.\n\n## Setup\n\nCopy it.\n# my-shop\n"],
  ["Ruby on Rails", "== README\n\nThis README would normally document whatever steps are necessary to get the\napplication up and running.\n\n* Ruby version\n"],
  ["Lovable", "# Welcome to your Lovable project\n\n## Project info\n\n**URL**: https://lovable.dev/projects/1\n\n## How can I edit this code?\n\nThere are several ways.\n\n## Can I connect a custom domain to my Lovable project?\n\nYes.\n"],
  ["Google AI Studio", '<div align="center">\n<img width="1200" src="banner.png" />\n</div>\n\n# Run and deploy your AI Studio app\n\nThis contains everything you need to run your app locally.\n\n## Run Locally\n\n**Prerequisites:**  Node.js\n'],
  ["Vue CLI", "# my-shop\n\n## Project setup\n```\nnpm install\n```\n\n### Compiles and hot-reloads for development\n```\nnpm run serve\n```\n\n### Customize configuration\nSee [Configuration Reference](https://cli.vuejs.org/config/).\n"],
];

test("RepoPolis knows the readme that a toolkit puts in every new project", () => {
  for (const [toolkit, readme] of STARTERS) assert.equal(starterOf(readme, shop), toolkit, readme.slice(0, 80));
});

test("with something in it that somebody wrote, a readme is the project's own", () => {
  const own = [
    `A prototype for the thesis of Kim Cruz.\n\n${NEXT}`, // above it
    `${NEXT}\n## About the shop\n\nIt sells plants.\n`, // below it
    "# My shop\n\nA new Flutter project.\n\n## Screenshots\n\n![](a.png)\n",
    "# My shop\n\nSells plants. This project was bootstrapped with Create React App.\n",
    "# My shop\n\nBuilt with Next.js and Laravel.\n\n## Getting Started\n\nRun it.\n",
    "", "# My shop\n",
  ];
  for (const readme of own) assert.equal(starterOf(readme, shop), undefined, readme.slice(0, 80));
  // In the toolkit's own project, it is about the project.
  assert.equal(starterOf(STARTERS.find(([t]) => t === "Laravel")![1], { name: "laravel", owner: "laravel" }), undefined);
});

const APP = { "src/main.jsx": 'import { App } from "./App.jsx";\nApp();\n', "src/App.jsx": "export function App() {\n  return <p>Hi</p>;\n}\n", "package.json": '{ "name": "my-shop" }' };

test("such a readme says what it is, and it's no stop on the first tour", async () => {
  const map = await mapOf({ ...APP, "README.md": VITE });
  assert.equal(purposesOf(map).get("README.md")?.text, "The readme that Vite puts in every new project. It says little or nothing about this one.");
  const tour = highlightsTour(map);
  assert.equal(tour.stops[0].title, "The front door");
  assert.doesNotMatch(tour.text, /what it's for/);
  const written = await mapOf({ ...APP, "README.md": "# My shop\n\nSells plants.\n" });
  assert.equal(highlightsTour(written).stops[0].path, "README.md");
  assert.match(purposesOf(written).get("README.md")!.text, /^Introduces the project/);
  assert.ok(!hasFirstTour(await mapOf({ "README.md": VITE, "logo.json": "{}" })));
});

test("a readme deep in the project isn't said to be about all of it", async () => {
  const deep = { ...APP, "README.md": VITE, "ios/Assets/LaunchImage.imageset/README.md": "# Launch Screen Assets\n\nReplace the pictures here.\n" };
  assert.equal(highlightsTour(await mapOf(deep)).stops[0].title, "The front door");
  assert.equal(highlightsTour(await mapOf({ ...deep, "src/README.md": "# The shop\n\nSells plants.\n" })).stops[0].path, "src/README.md");
  // GitHub shows the one in "docs" when there's none at the top.
  assert.equal(highlightsTour(await mapOf({ ...APP, "docs/README.md": "# The shop\n\nSells plants.\n" })).stops[0].path, "docs/README.md");
});

test("recognising such a readme stays quick, whatever is in it", () => {
  const strange = [`This is a ${"[Next.js](".repeat(2000)}`, `${"# a\n".repeat(150)}`, `This template should help get you started developing with ${"in ".repeat(5000)}`, `# ${"[".repeat(15000)}`, `${"=".repeat(19000)}`, `# ${"`*".repeat(9000)}`];
  const time = quickest(100, () => () => strange.forEach((readme) => starterOf(readme, shop)));
  assert.ok(time < 100, `${time} ms`);
});
