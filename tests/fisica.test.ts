// Oráculo de física del horizonte (tests/golden/physics.json): el mismo fichero
// que consume la suite de Godot, con su misma tolerancia relativa.

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  computeHorizonGeometry,
  computeHorizonRefractionAngle,
  computeLeftRightDrop,
  computeObjectGeometry,
  computeRefractedRadius,
  computeRefractionCoeff,
  computeRefractionFactor,
  computeTempGradientFromK,
  datosHorizonte,
  horizonScreenOffset,
  refraccionAparente,
} from "../core/physics";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const golden = JSON.parse(await readFile(join(ROOT, "tests/golden/physics.json"), "utf8"));

/** Tolerancia de la suite de Godot: 1e-9 relativa. */
const mismo = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

const comodo = (got: object, want: Record<string, number>, donde: string) => {
  for (const clave of Object.keys(want)) {
    const a = (got as Record<string, number>)[clave] ?? Number.NaN;
    const b = want[clave] ?? Number.NaN;
    expect(mismo(a, b), `${donde}.${clave}: ${a} != ${b}`).toBe(true);
  }
};

describe("física del horizonte (oráculo physics.json)", () => {
  it("coeficiente de refracción", () => {
    for (const c of golden.coeff) expect(mismo(computeRefractionCoeff(c.P, c.T, c.d), c.k), `P=${c.P}`).toBe(true);
  });

  it("gradiente desde k", () => {
    for (const g of golden.gradient) expect(mismo(computeTempGradientFromK(g.k, g.T, g.P), g.g), `k=${g.k}`).toBe(true);
  });

  it("factor de refracción", () => {
    for (const f of golden.factor) expect(mismo(computeRefractionFactor(f.k), f.a), `k=${f.k}`).toBe(true);
  });

  it("radio refractado", () => {
    for (const r of golden.radius) expect(mismo(computeRefractedRadius(r.R, r.a), r.R * r.a)).toBe(true);
  });

  it("geometría del horizonte", () => {
    for (const h of golden.horizon) comodo(computeHorizonGeometry(h.Rr, h.h), h.g, `Rr=${h.Rr} h=${h.h}`);
  });

  it("herradura lateral", () => {
    for (const lr of golden.leftRight) {
      const geo = lr.geo;
      const got = computeLeftRightDrop(
        lr.va,
        lr.ratio,
        geo.horizDistLineOfSight,
        geo.horizDistOnEyeLvl,
        geo.horizDropAnglFromEyeLvl,
        geo.horizDropFromEyeLvl,
      );
      comodo(got, lr.lr, `va=${lr.va}`);
    }
  });

  it("ángulo de refracción del horizonte", () => {
    for (const r of golden.refraction) {
      const ang = computeHorizonRefractionAngle(
        6371000,
        r.Rr,
        r.h,
        computeHorizonGeometry(r.Rr, r.h).horizSurfDist,
        r.k,
      );
      expect(mismo(ang, r.ang), `h=${r.h}`).toBe(true);
    }
  });

  it("geometría de objetos", () => {
    for (const o of golden.objects) {
      const got = computeObjectGeometry(o.dist, o.side, o.size, o.Rr, o.Rg, o.height, o.drop, o.ref, o.k);
      comodo(got, o.o, `dist=${o.dist}`);
    }
  });

  it("horizonte en pantalla: al frente cae f·tan(dip), herradura y simetría", () => {
    const dip = 0.0005;
    const f = 500;
    const center = horizonScreenOffset(f, 0, dip, 0);
    expect(center.x).toBeCloseTo(0, 9);
    expect(center.y).toBeCloseTo(f * Math.tan(dip), 9);
    const side = horizonScreenOffset(f, 0, dip, 0.3);
    const other = horizonScreenOffset(f, 0, dip, -0.3);
    expect(side.x).toBeCloseTo(-other.x, 9);
    expect(side.y).toBeCloseTo(other.y, 9);
    expect(side.y).toBeGreaterThan(center.y);
    const up = horizonScreenOffset(f, 0.2, dip, 0);
    expect(up.y).toBeGreaterThan(center.y);
    expect(Number.isFinite(horizonScreenOffset(f, 0, dip, Math.PI).y)).toBe(false);
  });

  it("datos del horizonte con la atmósfera actual: la refracción acerca el horizonte", () => {
    const datos = datosHorizonte(1013.25, 288.15);
    expect(datos.distance).toBeGreaterThan(4000);
    expect(datos.geometric).toBeGreaterThan(0);
    expect(datos.refracted).toBeLessThan(datos.geometric);
    expect(datos.refracted).toBeGreaterThan(0);
    expect(datos.k).toBeGreaterThan(0);
    // Más presión: más refracción y caída refractada aún menor.
    expect(datosHorizonte(1100, 288.15).refracted).toBeLessThan(datos.refracted);
  });

  it("la refracción aparente vale ~0,5° en el horizonte y casi nada arriba", () => {
    expect(refraccionAparente(0)).toBeGreaterThan(0.45);
    expect(refraccionAparente(0)).toBeLessThan(0.55);
    expect(refraccionAparente(45)).toBeGreaterThan(0.008);
    expect(refraccionAparente(45)).toBeLessThan(0.03);
    expect(refraccionAparente(90)).toBe(0);
  });
});
