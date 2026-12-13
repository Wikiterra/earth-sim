import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist", "coverage", "bench/out", "data"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.mjs"],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      // Regla de arquitectura del ROADMAP: `core/` es matemática pura.
      "no-restricted-imports": "off",
    },
  },
  {
    // `core/` no puede tocar three, ni el estado, ni la UI.
    files: ["core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["three", "three/*"], message: "core/ es matemática pura: three solo en world/ y render." },
            { group: ["@sim/*", "../sim/*", "@world/*", "../world/*", "@ui/*", "../ui/*"], message: "core/ no depende de sim, world ni ui." },
          ],
        },
      ],
    },
  },
  {
    files: ["tests/**/*.ts", "bench/**/*.mjs"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
);
