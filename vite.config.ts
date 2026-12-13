import { defineConfig } from "vite";
import { resolve } from "node:path";

// base './' para servir la app desde cualquier subruta (GitHub Pages) sin
// codificar el nombre del repo. Los datos de `data/` se sirven como estáticos
// con hash en el nombre; los shards de efemérides (corte 5) se generarán en
// `public/efemerides/` y no pasan por el bundler.
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // El oráculo de efemérides son ~800k muestras: no hace falta subir el
    // tiempo, pero sí avisar si un test tarda demasiado.
    testTimeout: 30_000,
  },
  resolve: {
    alias: {
      "@core": resolve(import.meta.dirname, "core"),
      "@sim": resolve(import.meta.dirname, "sim"),
      "@world": resolve(import.meta.dirname, "world"),
      "@ui": resolve(import.meta.dirname, "ui"),
    },
  },
});
