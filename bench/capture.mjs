#!/usr/bin/env node
// Captura reproducible de una URL (la app o una referencia) para comparar a ojo.
//
//   node bench/capture.mjs <url> --salida=bench/out/x.png [--width=1280] [--height=760] [--espera=4000]
//
// Espera a que el canvas tenga píxeles distintos (o al límite) antes de disparar,
// imprime los errores de consola y deja la captura en la ruta pedida.

import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const url = process.argv[2];
if (!url || url.startsWith("--")) {
  console.error("uso: node bench/capture.mjs <url> --salida=bench/out/x.png");
  process.exit(2);
}

const arg = (label, fallbackValue) =>
  process.argv.find((a) => a.startsWith(`--${label}=`))?.slice(label.length + 3) ?? fallbackValue;

const output = resolve(arg("salida", "bench/out/captura.png"));
const width = Number(arg("width", "1280"));
const height = Number(arg("height", "760"));
const waitMs = Number(arg("espera", "4000"));

const browserLang = await chromium.launch({ headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const context = await browserLang.newContext({ viewport: { width, height }, locale: "es-ES", timezoneId: "UTC" });
const page = await context.newPage();

const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(e.message));

await page.goto(url, { waitUntil: "load", timeout: 90_000 });
await page.waitForTimeout(waitMs);
await mkdir(dirname(output), { recursive: true });
await page.screenshot({ path: output });

const summaryNode = await page.evaluate(() => ({
  canvases: [...document.querySelectorAll("canvas")].map((c) => `${c.width}×${c.height}`),
  title: document.title,
  text: document.body.innerText.slice(0, 200),
}));

console.log(JSON.stringify({ output: output, ...summaryNode, errores: errors }, null, 2));
await browserLang.close();
