// Fechas de la simulación: los mismos casos que la suite de Godot
// (`tests/run.gd::_test_sim_date`).

import { describe, expect, it } from "vitest";
import { desdePartes, diaLunar, edadLunar, MES_SINODICO, partes, texto } from "../core/fechas";

describe("fecha de la simulación", () => {
  it("la fecha cero es el 1.1.2017 00:00 UTC", () => {
    expect(desdePartes(2017, 1, 1, 0, 0)).toBe(0);
  });

  it("el eclipse del 21.8.2017 18:00 es 232,75", () => {
    expect(Math.abs(desdePartes(2017, 8, 21, 18, 0) - 232.75)).toBeLessThan(1e-9);
  });

  it("partes de 360,5", () => {
    expect(partes(360.5)).toEqual({ year: 2017, month: 12, day: 27, hour: 12, minute: 0 });
  });

  it("texto de 232,75", () => {
    expect(texto(232.75)).toBe("2017-08-21 18:00 UTC");
  });

  it("ida y vuelta, también antes de 2017 y con minutos raros", () => {
    const casos = [
      [2016, 2, 29, 23, 59],
      [2017, 12, 31, 0, 1],
      [2024, 12, 25, 7, 7],
      [1969, 7, 20, 20, 17],
    ] as const;
    for (const [y, m, d, h, min] of casos) {
      const p = partes(desdePartes(y, m, d, h, min));
      expect([p.year, p.month, p.day, p.hour, p.minute]).toEqual([y, m, d, h, min]);
    }
  });

  it("un día fuera de mes se desborda (31 de febrero = 3 de marzo)", () => {
    const p = partes(desdePartes(2017, 2, 31, 0, 0));
    expect([p.month, p.day]).toEqual([3, 3]);
  });

  it("edad y día lunar dentro del mes sinódico", () => {
    for (const dt of [0, 100.25, 360.5, 232.75, -50.5]) {
      const edad = edadLunar(dt);
      expect(edad).toBeGreaterThanOrEqual(0);
      expect(edad).toBeLessThan(MES_SINODICO);
      expect(diaLunar(dt)).toBeGreaterThanOrEqual(1);
      expect(diaLunar(dt)).toBeLessThanOrEqual(30);
    }
  });
});
