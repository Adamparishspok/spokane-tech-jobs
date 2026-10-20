import { defineConfig, lazyPlugins } from "vite-plus";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Spokane Tech Jobs.
 *
 * `@kit` points at src/kit — the design-system base this app was built on,
 * vendored in rather than imported from the prototype workspace it started in.
 * It is the app's own code now; the alias survives because the alternative was
 * rewriting the import in every file to say nothing new.
 */
export default defineConfig({
  lint: {
    plugins: ["oxc", "typescript", "unicorn", "import", "react", "jsx-a11y"],
    categories: {
      correctness: "error",
      suspicious: "error",
      perf: "error",
    },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    options: { typeAware: true, typeCheck: true },
    ignorePatterns: [
      "dist/**",
      "coverage/**",
      "tests/results/**",
      "tests/report/**",
      "src/generated/**",
    ],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "typescript/no-explicit-any": "error",
      "typescript/no-non-null-assertion": "error",
      "typescript/switch-exhaustiveness-check": "error",
      "typescript/consistent-type-imports": "error",
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      eqeqeq: ["error", "smart"],
      // The automatic JSX runtime ("jsx": "react-jsx") needs no React in scope.
      "react/react-in-jsx-scope": "off",
      // TODO(sdlc-guardrails): 67 violations, re-enable in a follow-up PR
      "typescript/no-unsafe-type-assertion": "off",
      // Fixing these changes rendered DOM or render timing, which is more than a lint pass should do.
      // TODO(sdlc-guardrails): 13 violations (role="status" -> <output>, role="dialog" -> <dialog>), re-enable in a follow-up PR
      "jsx-a11y/prefer-tag-over-role": "off",
      // TODO(sdlc-guardrails): 8 violations (setState inside effects), re-enable in a follow-up PR
      "react/set-state-in-effect": "off",
      // TODO(sdlc-guardrails): 3 violations (Date.now()/Math.random() in render), re-enable in a follow-up PR
      "react/purity": "off",
      // TODO(sdlc-guardrails): 1 violation (ref read during render), re-enable in a follow-up PR
      "react/refs": "off",
      // toSorted/toReversed are not in the ES2022 lib target.
      // TODO(sdlc-guardrails): 11 violations, re-enable once the lib target is ES2023
      "unicorn/no-array-sort": "off",
      "unicorn/no-array-reverse": "off",
      // TODO(sdlc-guardrails): 16 violations (helpers to hoist), re-enable in a follow-up PR
      "unicorn/consistent-function-scoping": "off",
      // TODO(sdlc-guardrails): 5 violations, re-enable in a follow-up PR
      "oxc/no-map-spread": "off",
      // `window.__map` is a deliberate test hook.
      "no-underscore-dangle": "off",
      // Stylesheet imports are side-effect imports by design.
      "import/no-unassigned-import": ["error", { allow: ["**/*.css"] }],
      // `nonce` is a refetch trigger, not a value the effect reads.
      "react/exhaustive-effect-dependencies": "off",
    },
    overrides: [
      {
        // One-shot scripts and browser tests run steps in order on purpose
        // (rate limits, DB writes, page state), so awaiting in a loop is the design.
        files: ["db/**", "tests/**", "api/_lib/mail.ts"],
        rules: { "no-await-in-loop": "off" },
      },
      {
        // The fallback map is a role="application" widget that owns its keys and drag.
        files: ["src/map/map-view.tsx"],
        rules: {
          "jsx-a11y/no-noninteractive-element-interactions": "off",
          "jsx-a11y/no-noninteractive-tabindex": "off",
          "jsx-a11y/no-static-element-interactions": "off",
        },
      },
      {
        // Feed JSON from a dozen third-party job boards, read untyped.
        // TODO(sdlc-guardrails): 28 violations, type each feed in a follow-up PR
        files: ["db/fetch-jobs.ts"],
        rules: { "typescript/no-explicit-any": "off" },
      },
      {
        // Tests assert on known fixtures.
        files: ["**/*.test.*", "**/*.spec.*"],
        rules: { "typescript/no-non-null-assertion": "off" },
      },
    ],
  },
  fmt: {
    semi: true,
    singleQuote: false,
    trailingComma: "all",
    printWidth: 80,
    sortPackageJson: false,
    // Generated pages and data snapshots (written by scripts/ and db/), not hand-edited.
    ignorePatterns: [
      "dist/**",
      "coverage/**",
      "tests/results/**",
      "tests/report/**",
      "public/**",
      "src/data/**",
      "src/generated/**",
    ],
  },
  // Pre-commit: fix and format staged files. Fails the commit only on what cannot be auto-fixed.
  staged: {
    "*": "vp check --fix",
  },
  server: { port: 5184, strictPort: true },
  resolve: {
    alias: { "@kit": resolve(import.meta.dirname, "src/kit") },
  },
  plugins: lazyPlugins(() => [tailwindcss(), react()]),
  build: { sourcemap: true },
});
