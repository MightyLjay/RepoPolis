// How much the start page downloads before anything else, zipped the way a server sends it.
// Run "npm run build" first, then "npm run size". The 3D code isn't counted: it loads after this.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const html = readFileSync(".next/server/app/index.html", "utf8");
// A script with "noModule" is for browsers from before 2018. Others skip it.
const files = [...new Set(html.replace(/<script[^>]*\bnoModule\b[^>]*>/gi, "").match(/\/_next\/static\/[^"]+\.(?:js|css)/g) ?? [])];
const zipped = (path: string) => gzipSync(readFileSync(path)).length;

let total = zipped(".next/server/app/index.html");
for (const file of files) total += zipped(file.replace("/_next/", ".next/"));
console.log(`Start page: ${Math.round(total / 1024)} kB zipped, in ${files.length + 1} files.`);
