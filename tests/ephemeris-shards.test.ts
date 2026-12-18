// Efemérides por partes contra el binario completo: el mismo resultado que el
// oráculo, pero pidiendo solo el año necesario.

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { Ephemeris, type EphemerisHeader } from "../core/ephemeris";
import { yearFromJd, ShardedEphemeris, jdFromDate, type ShardIndex } from "../core/ephemeris-shards";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

let fullData: Ephemeris;
let toParts: ShardedEphemeris;
let bodies: string[];

beforeAll(async () => {
  const header = (await json("data/ephemeris.json")) as EphemerisHeader;
  const bin = await readFile(join(ROOT, "data/ephemeris.bin"));
  fullData = new Ephemeris(header, new Uint8Array(bin).buffer);
  const index = (await json("public/efemerides/indice.json")) as ShardIndex;
  toParts = new ShardedEphemeris(index, "efemerides", async (url) => {
    const data = await readFile(join(ROOT, "public", url));
    return new Uint8Array(data).buffer;
  });
  bodies = toParts.bodies();
});

const angleDelta = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe("efemérides por partes", () => {
  it("el índice cubre los doce cuerpos y el rango del binario", async () => {
    expect(bodies).toHaveLength(12);
    const header = (await json("data/ephemeris.json")) as EphemerisHeader;
    const index = (await json("public/efemerides/indice.json")) as ShardIndex;
    expect(index.epoch_jd_tt).toBe(header.epoch_jd_tt);
    expect(index.end_jd_tt).toBe(header.end_jd_tt);
    for (const body of bodies) {
      expect(index.bodies[body]!.step_days).toBe(header.bodies[body]!.step_days);
    }
  });

  it("coincide con el binario completo en 60 instantes al azar", async () => {
    const from = 2378496.5;
    const to = 2488434.5;
    for (let n = 0; n < 60; n += 1) {
      const jd = from + Math.random() * (to - from);
      for (const body of bodies) {
        const a = fullData.position(body, jd);
        const b = await toParts.position(body, jd);
        expect(a, `${body} @ ${jd}`).not.toBeNull();
        expect(b, `${body} @ ${jd}`).not.toBeNull();
        if (!a || !b) continue;
        expect(angleDelta(a.lon, b.lon), `${body} @ ${jd}: lon`).toBeLessThan(1e-6);
        expect(Math.abs(a.lat - b.lat), `${body} @ ${jd}: lat`).toBeLessThan(1e-6);
      }
    }
  }, 120_000);

  it("coincide en los bordes de año, donde se junta el margen", async () => {
    for (const year of [1800, 1900, 1999, 2000, 2017, 2100]) {
      for (const [month, day, clockText] of [
        [1, 1, 0],
        [1, 1, 23.5],
        [12, 31, 23.9],
        [7, 1, 12],
      ] as const) {
        const jd = jdFromDate(year, month, day) + clockText / 24;
        for (const body of bodies) {
          const a = fullData.position(body, jd);
          const b = await toParts.position(body, jd);
          if (!a) {
            expect(b).toBeNull();
            continue;
          }
          expect(b, `${body} en ${year}-${month}-${day} ${clockText}h`).not.toBeNull();
          if (!b) continue;
          expect(angleDelta(a.lon, b.lon), `${body} en ${year}-${month}-${day} ${clockText}h`).toBeLessThan(1e-6);
        }
      }
    }
  }, 120_000);

  it("el año de un JD es el civil (los bordes no se van al vecino)", () => {
    expect(yearFromJd(jdFromDate(2000, 1, 1) + 0.0001)).toBe(2000);
    expect(yearFromJd(jdFromDate(2000, 12, 31) + 0.99)).toBe(2000);
    expect(yearFromJd(jdFromDate(2001, 1, 1) + 0.5)).toBe(2001);
  });

  it("fuera de rango devuelve null sin pedir ficheros", async () => {
    expect(await toParts.position("sun", 2378496)).toBeNull();
    expect(await toParts.position("sun", 2488435)).toBeNull();
  });
});
