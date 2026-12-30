import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import svelte from "eslint-plugin-svelte";
import { defineConfig } from "eslint/config";
import globals from "globals";

export default defineConfig([
  // 0. Global Quarantine (managed by scripts/sync-ignores.js)
  {
    // @agent:ignore-start
    ignores: [
      "*.bak",
      "*.log",
      "*.template",
      "*.tmp",
      "**/*.lock",
      ".secrets",
      "**/.DS_Store",
      "**/.env*",
      "**/.*cache",
      "**/.git/**",
      "**/cache/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/Thumbs.db",
      "**/__snapshots__/**",
      "**/archive/**",
      "**/build/**",
      "**/bun.lockb",
      "**/coverage/**",
      "**/dist/**",
      "**/mcp.json",
      "**/node_modules/**",
      "**/out/**",
      "**/pnpm-lock.yaml",
      "**/scratch/**",
      "**/templates/**",
      "**/test-results/**",
      "**/yarn.lock",
    ],
    // @agent:ignore-end
  },
  {
    // ESLint-specific global ignores (not managed by sync-ignores.js)
    ignores: ["**/*.html", "package-lock.json"],
  },

  // 1. Core JavaScript Engine Rules
  { ...js.configs.recommended, files: ["**/*.{js,mjs,cjs,jsx,ts,tsx}"] },
  { files: ["**/*.{js,mjs,cjs}"], languageOptions: { globals: { ...globals.browser, ...globals.node } } },

  // 2. Svelte 5 Rules
  ...svelte.configs["flat/recommended"],
  { files: ["**/*.svelte"], languageOptions: { globals: { ...globals.browser } } },

  // 3. Prettier conflict disable (keep last)
  prettier,
  ...svelte.configs["flat/prettier"],
]);
