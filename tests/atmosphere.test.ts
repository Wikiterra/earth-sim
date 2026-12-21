import { describe, expect, it } from "vitest";
import { airAt, horizonAt, refractionAt, standardAtmosphere, twilight } from "../core/atmosphere";
import { refractionCoefficient } from "../core/horizon-view";

describe("atmósfera estándar (ISA)", () => {
  it("da los valores de la ISA al nivel del mar, en la troposfera y en la estratosfera", () => {
    const sea = standardAtmosphere(0);
    expect(sea.temperatureK).toBeCloseTo(288.15, 6);
    expect(sea.pressureMbar).toBeCloseTo(1013.25, 4);
    expect(sea.densityKgM3).toBeCloseTo(1.225, 3);

    const five = standardAtmosphere(5000);
    expect(five.temperatureK).toBeCloseTo(255.65, 1);
    expect(five.pressureMbar).toBeCloseTo(540.2, 0);

    // 11 km geométricos son ~10,98 km geopotenciales: la tropopausa ronda 216,7 K y 227 hPa.
    const tropopause = standardAtmosphere(11_000);
    expect(tropopause.temperatureK).toBeCloseTo(216.65, 0);
    expect(tropopause.pressureMbar).toBeGreaterThan(225);
    expect(tropopause.pressureMbar).toBeLessThan(228);

    // Estratosfera inferior: temperatura constante y presión cayendo.
    const twenty = standardAtmosphere(20_000);
    expect(twenty.temperatureK).toBeCloseTo(216.65, 0);
    expect(twenty.pressureMbar).toBeGreaterThan(54);
    expect(twenty.pressureMbar).toBeLessThan(56);
    expect(twenty.pressureMbar).toBeLessThan(tropopause.pressureMbar);

    // A 100 km el aire es casi nada (la capa se prolonga isoterma).
    const high = standardAtmosphere(100_000);
    expect(high.pressureMbar).toBeLessThan(0.001);
    expect(high.densityKgM3).toBeLessThan(1e-5);
  });

  it("escala con la presión y temperatura del mar sin cambiar el perfil", () => {
    const normal = airAt(0, 1013.25, 288.15);
    expect(normal.temperatureK).toBeCloseTo(288.15, 6);
    const cold = airAt(0, 1050, 270);
    expect(cold.pressureMbar).toBeCloseTo(1050, 4);
    expect(cold.temperatureK).toBeCloseTo(270, 4);
    expect(airAt(5000, 1050, 270).temperatureK).toBeLessThan(normal.temperatureK);
  });

  it("la refracción coincide con el oráculo a nivel del mar y baja al subir", () => {
    for (const [p, t] of [[1013.25, 288.15], [1050, 270], [900, 300]] as const) {
      expect(refractionAt("pt", 0, p, t)).toBeCloseTo(refractionCoefficient("pt", p, t), 12);
    }
    const ground = refractionAt("pt", 0, 1013.25, 288.15);
    const tenKm = refractionAt("pt", 10_000, 1013.25, 288.15);
    const fiftyKm = refractionAt("pt", 50_000, 1013.25, 288.15);
    expect(tenKm).toBeGreaterThan(0);
    expect(tenKm).toBeLessThan(ground * 0.5);
    expect(fiftyKm).toBeLessThan(tenKm * 0.05);
    // Un modo fijo no depende de la altura.
    expect(refractionAt("0.13", 30_000, 1013.25, 288.15)).toBe(0.13);
    expect(refractionAt("0", 0, 1013.25, 288.15)).toBe(0);
  });

  it("el horizonte con el aire local se acerca al subir (menos refracción)", () => {
    const ground = horizonAt(1.7, "pt", 1013.25, 288.15);
    const fiveKm = horizonAt(5000, "pt", 1013.25, 288.15);
    // A 5 km el horizonte geométrico es mayor que a 1,7 m, pero k es mucho menor que 0,17.
    expect(fiveKm.k).toBeLessThan(ground.k * 0.75);
    expect(fiveKm.distance).toBeGreaterThan(200_000);
    // La caída del horizonte es mayor (el ojo está más alto) aunque la refracción sea menor.
    expect(fiveKm.refracted).toBeGreaterThan(1);
    // A nivel del mar coincide con el oráculo de physics; a 1,7 m de ojo, casi (el aire ya es algo más tenue).
    const oracle = refractionCoefficient("pt", 1013.25, 288.15);
    expect(horizonAt(0, "pt", 1013.25, 288.15).k).toBeCloseTo(oracle, 12);
    expect(ground.k).toBeCloseTo(oracle, 4);
    expect(ground.k).toBeLessThan(oracle);
  });
});

describe("atardecer", () => {
  it("es pleno con el Sol en el horizonte y no lo hay de día alto ni de noche", () => {
    expect(twilight(0)).toBe(1);
    expect(twilight(20)).toBe(0);
    expect(twilight(-15)).toBe(0);
    expect(twilight(6)).toBeGreaterThan(0);
  });
});
