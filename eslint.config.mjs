import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  globalIgnores(["node_modules", "main.js", "esbuild.config.mjs", "scripts", "test", "examples", "work", "research", "docs", "types"]),
  ...obsidianmd.configs.recommended,
  {
    // Janus runs the widget scripts and OpenUI packs that users keep in their own vault; that is
    // the plugin's purpose. Obsidian's `no-new-func` check cannot be disabled in code, so the
    // automated review will still report these two calls. See
    // docs/decisions/2026-12-08-dynamic-code-and-automated-review.md. Everything else stays an
    // error, so this does not hide new problems.
    files: ["src/renderer.ts", "src/openui-pack.ts"],
    rules: { "obsidianmd/rule-custom-message": "warn" }
  },
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.*"] },
        tsconfigRootDir: import.meta.dirname
      }
    }
  }
]);
