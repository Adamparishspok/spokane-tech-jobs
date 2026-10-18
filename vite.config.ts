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
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: false, typeCheck: false },
  },
  fmt: {
    semi: true,
    singleQuote: false,
    trailingComma: "all",
    printWidth: 80,
    sortPackageJson: false,
    ignorePatterns: [],
  },
  server: { port: 5184, strictPort: true },
  resolve: {
    alias: { "@kit": resolve(import.meta.dirname, "src/kit") },
  },
  plugins: lazyPlugins(() => [tailwindcss(), react()]),
  build: { sourcemap: true },
});
