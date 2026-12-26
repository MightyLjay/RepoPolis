// Rules the site sends to the visitor's browser with every page and every answer. The browser enforces them.

/** Where the page reads code and pictures of a public repo from, without our server (see source.ts). */
const GITHUB_FILES = "https://raw.githubusercontent.com";

/**
 * What a page may load, and from where. Anything not listed is refused.
 *
 * Scripts written inside the page are allowed ('unsafe-inline'), because Next.js puts its own there. The
 * stricter way, a new secret number in every page, would mean building the start page again for each visitor.
 * Scripts from other sites stay refused. What a visitor or a repo writes is only ever shown as text, also in the
 * diagrams, which Mermaid draws in its strict mode.
 */
const contentPolicy = (dev: boolean): string =>
  Object.entries({
    "default-src": ["'self'"],
    // WebAssembly runs the parser that reads a picked folder.
    "script-src": ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", ...(dev ? ["'unsafe-eval'"] : [])],
    // React and Mermaid set styles on elements.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", GITHUB_FILES],
    "connect-src": ["'self'", GITHUB_FILES],
    "worker-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
    // No other site can show RepoPolis inside its own pages. Links, pictures and badges aren't affected.
    "frame-ancestors": ["'none'"],
  }).map(([name, sources]) => `${name} ${sources.join(" ")}`).join("; ");

/** For the README badge. It's a drawing, so even when someone opens it by itself it may load and run nothing. */
export const BADGE_POLICY = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";

/** `dev` is for `npm run dev`, where React runs text as code to show better errors. */
export const securityHeaders = (dev = false): { key: string; value: string }[] => [
  { key: "Content-Security-Policy", value: contentPolicy(dev) },
  { key: "X-Frame-Options", value: "DENY" }, // frame-ancestors, for old browsers
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
