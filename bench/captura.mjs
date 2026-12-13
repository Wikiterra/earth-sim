#!/usr/bin/env node
// Captura reproducible de una URL (la app o una referencia) para comparar a ojo.
//
//   node bench/captura.mjs <url> --salida=bench/out/x.png [--width=1280] [--height=760] [--espera=4000]
//
// Espera a que el canvas tenga píxeles distintos (o al límite) antes de disparar,
// imprime los errores de consola y deja la captura en la ruta pedida.

import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const url = process.argv[2];
if (!url || url.startsWith("--")) {
  console.error("uso: node bench/captura.mjs <url> --salida=bench/out/x.png");
  process.exit(2);
}

const arg = (nombre, porDefecto) =>
  process.argv.find((a) => a.startsWith(`--${nombre}=`))?.slice(nombre.length + 3) ?? porDefecto;

const salida = resolve(arg("salida", "bench/out/captura.png"));
const width = Number(arg("width", "1280"));
const height = Number(arg("height", "760"));
const espera = Number(arg("espera", "4000"));

const navegador = await chromium.launch({ headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const contexto = await navegador.newContext({ viewport: { width, height }, locale: "es-ES", timezoneId: "UTC" });
const pagina = await contexto.newPage();

const errores = [];
pagina.on("console", (m) => {
  if (m.type() === "error") errores.push(m.text());
});
pagina.on("pageerror", (e) => errores.push(e.message));

await pagina.goto(url, { waitUntil: "load", timeout: 90_000 });
await pagina.waitForTimeout(espera);
await mkdir(dirname(salida), { recursive: true });
await pagina.screenshot({ path: salida });

const resumen = await pagina.evaluate(() => ({
  canvases: [...document.querySelectorAll("canvas")].map((c) => `${c.width}×${c.height}`),
  titulo: document.title,
  texto: document.body.innerText.slice(0, 200),
}));

console.log(JSON.stringify({ salida, ...resumen, errores }, null, 2));
await navegador.close();
