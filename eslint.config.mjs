import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // These rules check code for the React Compiler, which RepoPolis doesn't use. They flag patterns the page
    // relies on: the 3D scene changes three.js objects in place every frame, callbacks are kept in refs so
    // listeners always call the newest one, and the 3D view is loaded again as a new component after a failure.
    // Changing them would change how the page behaves, so for now they are warnings: still shown, never hidden.
    // The places they point to are listed in docs/reports/phase-1-safety-net.md.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/use-memo": "warn",
      "react-hooks/static-components": "warn",
    },
  },
  globalIgnores([
    // Next.js's own defaults
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Made by scripts or by `npm run analyze`, never written by hand
    "maps/**",
    "test-results/**", // the browser tests leave their made-up projects here
    "public/tree-sitter/**",
  ]),
]);
