// Loaded into the server before Next.js starts (see playwright.config.ts). It takes the place of the internet:
// GitHub, Google's AI and the database are pretended, and anything else is refused. So the browser tests use the
// real server and the real pages, cost nothing, and can't reach a real key or real data.
import { archive } from "../archive.ts";
import { COMMIT, SHOP } from "./project.ts";

const realFetch = globalThis.fetch;
const rows = new Map<string, string>();

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  switch (url.hostname) {
    case "localhost": return realFetch(input, init);
    case "github.com": return gitHub(url);
    case "codeload.github.com": return url.pathname.startsWith("/corner/giant/") ? endless(init!.signal!) : new Response(new Uint8Array(archive(SHOP, COMMIT)));
    case "api.github.com": return Response.json({ C: 1_500_000_000 }); // how much code there is, only asked for a large download
    case "raw.githubusercontent.com": return file(url);
    case "generativelanguage.googleapis.com": return gemini(String(init?.body));
    case "database.example": return database(url, init);
  }
  throw new Error(`The tests don't use the internet, but something asked for ${url}`);
};

function gitHub(url: URL): Response {
  if (url.pathname.startsWith("/nobody/")) return new Response("Repository not found.", { status: 401 });
  return new Response(`0050${COMMIT} HEAD symref-target:refs/heads/main\n003d${COMMIT} refs/heads/main\n0000`);
}

/** A download that never stops, like one of a far too big project. */
const endless = (stop: AbortSignal) => new Response(new ReadableStream({
  start: (to) => stop.addEventListener("abort", () => to.error(stop.reason)),
  async pull(to) {
    await new Promise((go) => setTimeout(go, 50));
    if (!stop.aborted) to.enqueue(new Uint8Array(1_000_000));
  },
}));

function file(url: URL): Response {
  const text = SHOP[url.pathname.split("/").slice(4).join("/")];
  return text === undefined ? new Response("404: Not Found", { status: 404 }) : new Response(typeof text === "string" ? text : new Uint8Array(text));
}

function gemini(body: string): Response {
  if (body.includes("Is the AI down?")) return Response.json({ error: { code: 503, message: "The model is overloaded.", status: "UNAVAILABLE" } }, { status: 503 });
  const reply = body.includes("Give every folder") ? NAMES : body.includes("Say what each of these files is for") ? purposesFor(body) : body.includes("Explain this file") ? EXPLANATION : ANSWER;
  return Response.json({
    candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(reply) }] }, finishReason: "STOP", index: 0 }],
    usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
  });
}

function database(url: URL, init?: RequestInit): Response {
  if (url.pathname === "/rest/v1/rpc/clear_old_maps") return Response.json([]); // there's always room here
  if (init?.method === "POST") {
    const row = JSON.parse(String(init.body));
    rows.set(row.key, row.data);
    return new Response(null, { status: 201 });
  }
  const data = rows.get((url.searchParams.get("key") ?? "").replace(/^eq\./, ""));
  return Response.json(data ? [{ data }] : []);
}

const NAMES = {
  project: "A shop that sells bread.",
  districts: [{ path: "src", name: "Shop floor", about: "Where customers fill their cart and pay." }],
};

/** A folder with many files gets a sentence for each one that was sent. */
function purposesFor(body: string) {
  const many = [...new Set(body.match(/src\/many\/p\d+\.js/g) ?? [])];
  return many.length ? { files: many.map((path) => ({ path, purpose: `Sells number ${/\d+/.exec(path)![0]}.` })) } : PURPOSES;
}

const PURPOSES = {
  files: [
    { path: "src/checkout/pay.js", purpose: "Charges the customer's card, then empties the cart." },
    { path: "src/cart/cart.js", purpose: "Remembers what a customer wants to buy." },
    { path: "src/made-up.js", purpose: "Not a real file." },
  ],
};

const EXPLANATION = {
  role: "The cashier",
  text: "This file takes the payment, then empties the cart.",
  comparison: "It works like the person at the till.",
  parts: [{ name: "pay", text: "Charges the card." }],
};

const ANSWER = {
  text: "The shop charges the card first. Then it empties the cart.",
  stops: [
    { path: "src/shop.js", title: "The front door", caption: "The shop opens here." },
    { path: "src/checkout/pay.js", title: "The cashier", caption: "The card is charged here." },
    { path: "src/made-up.js", title: "Not a real file", caption: "The AI made this one up, so it must be dropped." },
  ],
  diagram: {
    boxes: [{ id: "a", label: "Open the shop", path: "src/shop.js" }, { id: "b", label: "Charge the card", path: "src/checkout/pay.js" }],
    arrows: [{ from: "a", to: "b", label: "asks" }],
  },
};
