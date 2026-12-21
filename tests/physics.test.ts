import { flattening } from "../core/physics";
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
  horizonData,
  horizonScreenOffset,
  apparentRefraction,
} from "../core/physics";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const golden = JSON.parse(await readFile(join(ROOT, "tests/golden/physics.json"), "utf8"));

/** Tolerancia de la suite de Godot: 1e-9 relativa. */
const same = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

const comfortable = (got: object, want: Record<string, number>, where: string) => {
  for (const key of Object.keys(want)) {
    const a = (got as Record<string, number>)[key] ?? Number.NaN;
    const b = want[key] ?? Number.NaN;
    expect(same(a, b), `${where}.${key}: ${a} != ${b}`).toBe(true);
  }
};

describe("física del horizonte (oráculo physics.json)", () => {
  it("coeficiente de refracción", () => {
    for (const c of golden.coeff) expect(same(computeRefractionCoeff(c.P, c.T, c.d), c.k), `P=${c.P}`).toBe(true);
  });

  it("gradiente desde k", () => {
    for (const g of golden.gradient) expect(same(computeTempGradientFromK(g.k, g.T, g.P), g.g), `k=${g.k}`).toBe(true);
  });

  it("factor de refracción", () => {
    for (const f of golden.factor) expect(same(computeRefractionFactor(f.k), f.a), `k=${f.k}`).toBe(true);
  });

  it("radio refractado", () => {
    for (const r of golden.radius) expect(same(computeRefractedRadius(r.R, r.a), r.R * r.a)).toBe(true);
  });

  it("geometría del horizonte", () => {
    for (const h of golden.horizon) comfortable(computeHorizonGeometry(h.Rr, h.h), h.g, `Rr=${h.Rr} h=${h.h}`);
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
      comfortable(got, lr.lr, `va=${lr.va}`);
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
      expect(same(ang, r.ang), `h=${r.h}`).toBe(true);
    }
  });

  it("geometría de objetos", () => {
    for (const o of golden.objects) {
      const got = computeObjectGeometry(o.dist, o.side, o.size, o.Rr, o.Rg, o.height, o.drop, o.ref, o.k);
      comfortable(got, o.o, `dist=${o.dist}`);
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
    const data = horizonData(1013.25, 288.15);
    expect(data.distance).toBeGreaterThan(4000);
    expect(data.geometric).toBeGreaterThan(0);
    expect(data.refracted).toBeLessThan(data.geometric);
    expect(data.refracted).toBeGreaterThan(0);
    expect(data.k).toBeGreaterThan(0);
    // Más presión: más refracción y caída refractada aún menor.
    expect(horizonData(1100, 288.15).refracted).toBeLessThan(data.refracted);
  });

  it("la refracción aparente vale ~0,5° en el horizonte y casi nada arriba", () => {
    expect(apparentRefraction(0)).toBeGreaterThan(0.45);
    expect(apparentRefraction(0)).toBeLessThan(0.55);
    expect(apparentRefraction(45)).toBeGreaterThan(0.008);
    expect(apparentRefraction(45)).toBeLessThan(0.03);
    expect(apparentRefraction(90)).toBe(0);
  });
});

describe("achatamiento del Sol y la Luna", () => {
  it("se nota en el horizonte y desaparece en lo alto", () => {
    expect(flattening(0)).toBeGreaterThan(0.75);
    expect(flattening(0)).toBeLessThan(0.9);
    expect(flattening(10)).toBeGreaterThan(flattening(0));
    expect(flattening(45)).toBeGreaterThan(0.99);
  });
});
