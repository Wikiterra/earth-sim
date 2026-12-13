// Efemérides por partes contra el binario completo: el mismo resultado que el
// oráculo, pero pidiendo solo el año necesario.

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { Efemerides, type CabeceraEfemerides } from "../core/efemerides";
import { anioDeJd, EfemeridesPorPartes, jdDeFecha, type IndiceShards } from "../core/efemerides-shards";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = async (rel: string) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));

let completo: Efemerides;
let partes: EfemeridesPorPartes;
let cuerpos: string[];

beforeAll(async () => {
  const cabecera = (await json("data/ephemeris.json")) as CabeceraEfemerides;
  const bin = await readFile(join(ROOT, "data/ephemeris.bin"));
  completo = new Efemerides(cabecera, new Uint8Array(bin).buffer);
  const indice = (await json("public/efemerides/indice.json")) as IndiceShards;
  partes = new EfemeridesPorPartes(indice, "efemerides", async (url) => {
    const datos = await readFile(join(ROOT, "public", url));
    return new Uint8Array(datos).buffer;
  });
  cuerpos = partes.cuerpos();
});

const difAngular = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe("efemérides por partes", () => {
  it("el índice cubre los doce cuerpos y el rango del binario", async () => {
    expect(cuerpos).toHaveLength(12);
    const cabecera = (await json("data/ephemeris.json")) as CabeceraEfemerides;
    const indice = (await json("public/efemerides/indice.json")) as IndiceShards;
    expect(indice.epoch_jd_tt).toBe(cabecera.epoch_jd_tt);
    expect(indice.end_jd_tt).toBe(cabecera.end_jd_tt);
    for (const cuerpo of cuerpos) {
      expect(indice.bodies[cuerpo]!.step_days).toBe(cabecera.bodies[cuerpo]!.step_days);
    }
  });

  it("coincide con el binario completo en 60 instantes al azar", async () => {
    const desde = 2378496.5;
    const hasta = 2488434.5;
    for (let n = 0; n < 60; n += 1) {
      const jd = desde + Math.random() * (hasta - desde);
      for (const cuerpo of cuerpos) {
        const a = completo.position(cuerpo, jd);
        const b = await partes.position(cuerpo, jd);
        expect(a, `${cuerpo} @ ${jd}`).not.toBeNull();
        expect(b, `${cuerpo} @ ${jd}`).not.toBeNull();
        if (!a || !b) continue;
        expect(difAngular(a.lon, b.lon), `${cuerpo} @ ${jd}: lon`).toBeLessThan(1e-6);
        expect(Math.abs(a.lat - b.lat), `${cuerpo} @ ${jd}: lat`).toBeLessThan(1e-6);
      }
    }
  }, 120_000);

  it("coincide en los bordes de año, donde se junta el margen", async () => {
    for (const anio of [1800, 1900, 1999, 2000, 2017, 2100]) {
      for (const [mes, dia, hora] of [
        [1, 1, 0],
        [1, 1, 23.5],
        [12, 31, 23.9],
        [7, 1, 12],
      ] as const) {
        const jd = jdDeFecha(anio, mes, dia) + hora / 24;
        for (const cuerpo of cuerpos) {
          const a = completo.position(cuerpo, jd);
          const b = await partes.position(cuerpo, jd);
          if (!a) {
            expect(b).toBeNull();
            continue;
          }
          expect(b, `${cuerpo} en ${anio}-${mes}-${dia} ${hora}h`).not.toBeNull();
          if (!b) continue;
          expect(difAngular(a.lon, b.lon), `${cuerpo} en ${anio}-${mes}-${dia} ${hora}h`).toBeLessThan(1e-6);
        }
      }
    }
  }, 120_000);

  it("el año de un JD es el civil (los bordes no se van al vecino)", () => {
    expect(anioDeJd(jdDeFecha(2000, 1, 1) + 0.0001)).toBe(2000);
    expect(anioDeJd(jdDeFecha(2000, 12, 31) + 0.99)).toBe(2000);
    expect(anioDeJd(jdDeFecha(2001, 1, 1) + 0.5)).toBe(2001);
  });

  it("fuera de rango devuelve null sin pedir ficheros", async () => {
    expect(await partes.position("sun", 2378496)).toBeNull();
    expect(await partes.position("sun", 2488435)).toBeNull();
  });
});
