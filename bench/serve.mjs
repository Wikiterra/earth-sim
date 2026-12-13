#!/usr/bin/env node
// Servidor estático mínimo para medir la exportación web de Godot y la app.
//
//   node bench/serve.mjs <carpeta> [--port=8080] [--coop] [--gzip]
//
// --coop  añade COOP/COEP, que es lo que pide el export con hilos
//         (SharedArrayBuffer). Sin esas cabeceras, Godot cae al modo sin hilos.
// --gzip  comprime al vuelo con gzip cuando el cliente lo acepta, que es lo que
//         hace un hosting real (GitHub Pages, Cloudflare…). Sin esto se mide el
//         wasm crudo y la cifra no es comparable con la web publicada.
//
// `python -m http.server` no sirve aquí: responde 200 sin Content-Length y el
// navegador se queda esperando.

import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { createGzip } from "node:zlib";

const carpeta = process.argv[2];
if (!carpeta) {
  console.error("uso: node bench/serve.mjs <carpeta> [--port=8080] [--coop] [--gzip]");
  process.exit(2);
}

const raiz = resolve(carpeta);
const puerto = Number(process.argv.find((a) => a.startsWith("--port="))?.slice(7) ?? 8080);
const coop = process.argv.includes("--coop");
const gzip = process.argv.includes("--gzip");

const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".pck": "application/octet-stream",
  ".bin": "application/octet-stream",
  ".woff2": "font/woff2",
};

const YA_COMPRIMIDO = new Set([".png", ".jpg", ".webp", ".woff2", ".pck", ".gz", ".br"]);

createServer((req, res) => {
  const ruta = normalize(decodeURIComponent((req.url ?? "/").split("?")[0]));
  let archivo = join(raiz, ruta.endsWith("/") ? join(ruta, "index.html") : ruta);
  if (!archivo.startsWith(raiz)) {
    res.writeHead(403).end("fuera de la carpeta");
    return;
  }
  let stats;
  try {
    stats = statSync(archivo);
    if (stats.isDirectory()) {
      archivo = join(archivo, "index.html");
      stats = statSync(archivo);
    }
  } catch {
    res.writeHead(404).end("no encontrado");
    return;
  }

  const extension = extname(archivo).toLowerCase();
  const aceptaGzip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
  const comprimir = gzip && aceptaGzip && !YA_COMPRIMIDO.has(extension);

  const cabeceras = {
    "Content-Type": TIPOS[extension] ?? "application/octet-stream",
    "Cache-Control": "no-store",
  };
  if (comprimir) cabeceras["Content-Encoding"] = "gzip";
  else cabeceras["Content-Length"] = String(stats.size);
  if (coop) {
    cabeceras["Cross-Origin-Opener-Policy"] = "same-origin";
    cabeceras["Cross-Origin-Embedder-Policy"] = "require-corp";
  }

  res.writeHead(200, cabeceras);
  const flujo = createReadStream(archivo);
  if (comprimir) flujo.pipe(createGzip()).pipe(res);
  else flujo.pipe(res);
}).listen(puerto, "127.0.0.1", () => {
  console.log(
    `sirviendo ${raiz} en http://127.0.0.1:${puerto}/${[coop && "COOP/COEP", gzip && "gzip"].filter(Boolean).join(" ") || ""}`,
  );
});
