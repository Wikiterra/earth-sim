// Oráculo de efemérides (tests/golden/ephemeris_ref.json): 60 instantes
// pseudoaleatorios por cuerpo calculados con skyfield, más 12 filas
// contrastadas con Horizons. Misma tolerancia que la suite de Godot: 1".

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { Efemerides, type CabeceraEfemerides, type TablaDeltaT } from "../core/efemerides";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

interface Referencia {
  body: string;
  jd_tt: number;
  lon: number;
  lat: number;
  horizons?: boolean;
}

const ARCO_SEGUNDO = 1 / 3600;

/** Diferencia angular en grados, siempre en [-180, 180). */
function difAngular(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

let efemerides: Efemerides;
let refs: Referencia[];

beforeAll(async () => {
  const cabecera = (await json("data/ephemeris.json")) as CabeceraEfemerides;
  const deltaT = (await json("data/delta_t.json")) as TablaDeltaT;
  const bin = await readFile(join(ROOT, "data/ephemeris.bin"));
  const bytes = new Uint8Array(bin).buffer;
  efemerides = new Efemerides(cabecera, bytes, deltaT);
  refs = (await json("tests/golden/ephemeris_ref.json")) as Referencia[];
});

describe("efemérides precalculadas", () => {
  it("reproduce las 732 referencias con error ≤ 1″", () => {
    let peor = 0;
    let fuera = 0;
    for (const e of refs) {
      const p = efemerides.position(e.body, e.jd_tt);
      if (!p) {
        fuera += 1;
        continue;
      }
      const error = Math.max(Math.abs(difAngular(p.lon, e.lon)), Math.abs(p.lat - e.lat));
      peor = Math.max(peor, error);
      expect(error, `${e.body} @ ${e.jd_tt}`).toBeLessThanOrEqual(ARCO_SEGUNDO);
    }
    expect(fuera).toBe(0);
    expect(peor).toBeLessThanOrEqual(ARCO_SEGUNDO);
  });

  it("respeta los bordes del rango", () => {
    expect(efemerides.position("sun", 2378496)).toBeNull();
    expect(efemerides.inRange(2451545)).toBe(true);
    expect(efemerides.inRange(2488435)).toBe(false);
  });

  it("marca Mercurio retrógrado los días que toca", () => {
    expect(efemerides.position("mercury", 2460065.5)?.retrograde).toBe(true);
    expect(efemerides.position("mercury", 2460150.5)?.retrograde).toBe(false);
  });

  it("ΔT en J2000 y fuera de rango", () => {
    expect(Math.abs(efemerides.deltaTDays(2451545) * 86400 - 63.8)).toBeLessThan(0.5);
    expect(efemerides.deltaTDays(2000000) * 86400).toBeGreaterThan(0);
  });
});
