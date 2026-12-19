import { describe, expect, it } from "vitest";
import { densityAt, drawnFraction, LAYERS_PREM, paintStrata, THICKNESS_KM } from "../core/strata";
import { shadowPoint } from "../core/eclipse-path";
import { straightSight } from "../core/flat-sight";
import { fromParts } from "../core/dates";

describe("corte del terreno", () => {
  it("cubre los 3.500 km, siete veces los 500 de antes, con capas ordenadas y más densas hacia abajo", () => {
    expect(LAYERS_PREM.at(-1)!.bottom).toBe(THICKNESS_KM);
    expect(densityAt(1)).toBeLessThan(densityAt(30));
    expect(densityAt(30)).toBeLessThan(densityAt(450));
    expect(densityAt(450)).toBeLessThan(densityAt(3000));
    expect(drawnFraction(35)).toBeGreaterThan(0.15);
  });

  it("pinta siempre lo mismo y opaco", () => {
    const a = paintStrata(256, 64);
    expect(a).toEqual(paintStrata(256, 64));
    expect(a.filter((_, i) => i % 4 === 3).every((v) => v === 255)).toBe(true);
  });
});

describe("sombra del eclipse", () => {
  const km = (a: { lat: number; lng: number }, lat: number, lng: number) =>
    111 * Math.hypot(a.lat - lat, (a.lng - lng) * Math.cos((lat * Math.PI) / 180));

  it("pasa cerca de los máximos del catálogo de la NASA", () => {
    expect(km(shadowPoint(fromParts(2017, 8, 21, 18, 26))!, 37.0, -87.7)).toBeLessThan(400);
    expect(km(shadowPoint(fromParts(2024, 4, 8, 18, 17))!, 25.3, -104.1)).toBeLessThan(400);
    expect(km(shadowPoint(fromParts(2027, 8, 2, 10, 7))!, 25.5, 33.2)).toBeLessThan(400);
  });

  it("no existe sin eclipse", () => {
    expect(shadowPoint(fromParts(2024, 4, 15, 12, 0))).toBeNull();
  });
});

describe("visual recta en el disco", () => {
  it("pone el Sol en el cenit justo bajo él", () => {
    expect(straightSight({ lat: 10, lng: 30 }, 0, 10, 30, 1, 9000).elevation).toBeCloseTo(90, 4);
  });

  it("nunca lo pone bajo el horizonte", () => {
    expect(straightSight({ lat: -20, lng: 180 }, 0, 40, 0, 1, 9000).elevation).toBeGreaterThan(0);
  });
});
