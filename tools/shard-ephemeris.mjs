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
const MARGEN_DIAS = 30;
const ANIO_DESDE = 1800;
/** Con --si-falta no rehace los trozos si ya están al día (para pretest/CI). */
const SI_FALTA = process.argv.includes("--si-falta");
const ANIO_HASTA = 2100;

/** JD de una fecha gregoriana a las 0h UT (Meeus 7.1, la misma que natal.ts). */
function jdDeFecha(year, month, day) {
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

const bisiesto = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

async function main() {
  const rutaIndice = join(ROOT, "public", "efemerides", "indice.json");
  if (SI_FALTA && existsSync(rutaIndice)) {
    const { statSync } = await import("node:fs");
    const bin = join(ROOT, "data", "ephemeris.bin");
    if (statSync(rutaIndice).mtimeMs >= statSync(bin).mtimeMs) {
      console.log("efemérides troceadas al día; no se regeneran.");
      return;
    }
  }
  const cabecera = JSON.parse(await readFile(join(ROOT, "data", "ephemeris.json"), "utf8"));
  const bin = await readFile(join(ROOT, "data", "ephemeris.bin"));
  const salida = join(ROOT, "public", "efemerides");
  if (!existsSync(join(ROOT, "data", "ephemeris.bin"))) throw new Error("falta data/ephemeris.bin");

  const indice = {
    version: 1,
    epoch_jd_tt: cabecera.epoch_jd_tt,
    end_jd_tt: cabecera.end_jd_tt,
    margen_dias: MARGEN_DIAS,
    bodies: {},
  };

  let ficheros = 0;
  let bytes = 0;

  for (const [cuerpo, b] of Object.entries(cabecera.bodies)) {
    indice.bodies[cuerpo] = { start_jd_tt: b.start_jd_tt, step_days: b.step_days };
    await mkdir(join(salida, cuerpo), { recursive: true });

    for (let anio = ANIO_DESDE; anio <= ANIO_HASTA; anio += 1) {
      const jdInicio = jdDeFecha(anio, 1, 1);
      const jdDesde = jdInicio - MARGEN_DIAS;
      const jdHasta = jdInicio + (bisiesto(anio) ? 366 : 365) + MARGEN_DIAS;
      const i0 = Math.max(0, Math.floor((jdDesde - b.start_jd_tt) / b.step_days));
      const i1 = Math.min(b.count, Math.ceil((jdHasta - b.start_jd_tt) / b.step_days) + 1);
      if (i1 <= i0) continue;
      const trozo = bin.subarray(b.offset + i0 * 8, b.offset + i1 * 8);
      await writeFile(join(salida, cuerpo, `${anio}.bin`), trozo);
      ficheros += 1;
      bytes += trozo.length;
    }
  }

  await writeFile(join(salida, "indice.json"), `${JSON.stringify(indice, null, 2)}\n`);
  console.log(`${ficheros} ficheros, ${(bytes / 1024 / 1024).toFixed(1)} MB en public/efemerides/ (${ANIO_DESDE}-${ANIO_HASTA}).`);
}

await main();
