// Oráculo de efemérides (tests/golden/ephemeris_ref.json): 60 instantes
// pseudoaleatorios por cuerpo calculados con skyfield, más 12 filas
// contrastadas con Horizons. Misma tolerancia que la suite de Godot: 1".

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { Ephemeris, type EphemerisHeader, type DeltaTTable } from "../core/ephemeris";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

interface Reference {
  body: string;
  jd_tt: number;
  lon: number;
  lat: number;
  horizons?: boolean;
}

const ARC_SECOND = 1 / 3600;

/** Diferencia angular en grados, siempre en [-180, 180). */
function angleDelta(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

let ephemeris: Ephemeris;
let refs: Reference[];

beforeAll(async () => {
  const header = (await json("data/ephemeris.json")) as EphemerisHeader;
  const deltaT = (await json("data/delta_t.json")) as DeltaTTable;
  const bin = await readFile(join(ROOT, "data/ephemeris.bin"));
  const bytes = new Uint8Array(bin).buffer;
  ephemeris = new Ephemeris(header, bytes, deltaT);
  refs = (await json("tests/golden/ephemeris_ref.json")) as Reference[];
});

describe("efemérides precalculadas", () => {
  it("reproduce las 732 referencias con error ≤ 1″", () => {
    let worst = 0;
    let outside = 0;
    for (const e of refs) {
      const p = ephemeris.position(e.body, e.jd_tt);
      if (!p) {
        outside += 1;
        continue;
      }
      const error = Math.max(Math.abs(angleDelta(p.lon, e.lon)), Math.abs(p.lat - e.lat));
      worst = Math.max(worst, error);
      expect(error, `${e.body} @ ${e.jd_tt}`).toBeLessThanOrEqual(ARC_SECOND);
    }
    expect(outside).toBe(0);
    expect(worst).toBeLessThanOrEqual(ARC_SECOND);
  });

  it("respeta los bordes del rango", () => {
    expect(ephemeris.position("sun", 2378496)).toBeNull();
    expect(ephemeris.inRange(2451545)).toBe(true);
    expect(ephemeris.inRange(2488435)).toBe(false);
  });

  it("marca Mercurio retrógrado los días que toca", () => {
    expect(ephemeris.position("mercury", 2460065.5)?.retrograde).toBe(true);
    expect(ephemeris.position("mercury", 2460150.5)?.retrograde).toBe(false);
  });

  it("ΔT en J2000 y fuera de rango", () => {
    expect(Math.abs(ephemeris.deltaTDays(2451545) * 86400 - 63.8)).toBeLessThan(0.5);
    expect(ephemeris.deltaTDays(2000000) * 86400).toBeGreaterThan(0);
  });
});
