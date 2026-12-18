#!/usr/bin/env node
// Trocea data/ephemeris.bin en ficheros por cuerpo y año para servirlos por
// partes: el navegador pide solo el año que necesita (~4-12 KB por cuerpo) y
// nunca descarga los 10,5 MB.
//
//   node tools/shard-ephemeris.mjs
//
// Salida (ignorada por git, regenerable desde data/):
//   public/efemerides/<cuerpo>/<año>.bin   float32 LE [lon, lat] por muestra
//   public/efemerides/indice.json          rejilla de cada cuerpo y margen
//
// Cada fichero cubre el año completo más `MARGEN_DIAS` a cada lado, de sobra
// para el stencil de 6 puntos de la interpolación. El cliente calcula el mismo
// primer índice que este script, así que no hace falta un manifiesto por fichero.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MARGIN_DAYS = 30;
const FIRST_YEAR = 1800;
/** Con --si-falta no rehace los trozos si ya están al día (para pretest/CI). */
const IF_MISSING = process.argv.includes("--si-falta");
const LAST_YEAR = 2100;

/** JD de una fecha gregoriana a las 0h UT (Meeus 7.1, la misma que natal.ts). */
function jdFromDate(year, month, day) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
}

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

async function main() {
  const indexPath = join(ROOT, "public", "efemerides", "indice.json");
  if (IF_MISSING && existsSync(indexPath)) {
    const { statSync } = await import("node:fs");
    const bin = join(ROOT, "data", "ephemeris.bin");
    if (statSync(indexPath).mtimeMs >= statSync(bin).mtimeMs) {
      console.log("efemérides troceadas al día; no se regeneran.");
      return;
    }
  }
  const header = JSON.parse(await readFile(join(ROOT, "data", "ephemeris.json"), "utf8"));
  const bin = await readFile(join(ROOT, "data", "ephemeris.bin"));
  const output = join(ROOT, "public", "efemerides");
  if (!existsSync(join(ROOT, "data", "ephemeris.bin"))) throw new Error("falta data/ephemeris.bin");

  const index = {
    version: 1,
    epoch_jd_tt: header.epoch_jd_tt,
    end_jd_tt: header.end_jd_tt,
    margen_dias: MARGIN_DAYS,
    bodies: {},
  };

  let fileCount = 0;
  let bytes = 0;

  for (const [body, b] of Object.entries(header.bodies)) {
    index.bodies[body] = { start_jd_tt: b.start_jd_tt, step_days: b.step_days };
    await mkdir(join(output, body), { recursive: true });

    for (let year = FIRST_YEAR; year <= LAST_YEAR; year += 1) {
      const jdStart = jdFromDate(year, 1, 1);
      const jdFrom = jdStart - MARGIN_DAYS;
      const jdTo = jdStart + (isLeap(year) ? 366 : 365) + MARGIN_DAYS;
      const i0 = Math.max(0, Math.floor((jdFrom - b.start_jd_tt) / b.step_days));
      const i1 = Math.min(b.count, Math.ceil((jdTo - b.start_jd_tt) / b.step_days) + 1);
      if (i1 <= i0) continue;
      const chunk = bin.subarray(b.offset + i0 * 8, b.offset + i1 * 8);
      await writeFile(join(output, body, `${year}.bin`), chunk);
      fileCount += 1;
      bytes += chunk.length;
    }
  }

  await writeFile(join(output, "indice.json"), `${JSON.stringify(index, null, 2)}\n`);
  console.log(`${fileCount} ficheros, ${(bytes / 1024 / 1024).toFixed(1)} MB en public/efemerides/ (${FIRST_YEAR}-${LAST_YEAR}).`);
}

await main();
