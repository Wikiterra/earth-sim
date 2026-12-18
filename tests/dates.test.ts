// Fechas de la simulación: los mismos casos que la suite de Godot
// (`tests/run.gd::_test_sim_date`).

import { describe, expect, it } from "vitest";
import { fromParts, lunarDay, moonAge, SYNODIC_MONTH, toParts, text } from "../core/dates";

describe("fecha de la simulación", () => {
  it("la fecha cero es el 1.1.2017 00:00 UTC", () => {
    expect(fromParts(2017, 1, 1, 0, 0)).toBe(0);
  });

  it("el eclipse del 21.8.2017 18:00 es 232,75", () => {
    expect(Math.abs(fromParts(2017, 8, 21, 18, 0) - 232.75)).toBeLessThan(1e-9);
  });

  it("partes de 360,5", () => {
    expect(toParts(360.5)).toEqual({ year: 2017, month: 12, day: 27, hour: 12, minute: 0 });
  });

  it("texto de 232,75", () => {
    expect(text(232.75)).toBe("2017-08-21 18:00 UTC");
  });

  it("ida y vuelta, también antes de 2017 y con minutos raros", () => {
    const cases = [
      [2016, 2, 29, 23, 59],
      [2017, 12, 31, 0, 1],
      [2024, 12, 25, 7, 7],
      [1969, 7, 20, 20, 17],
    ] as const;
    for (const [y, m, d, h, min] of cases) {
      const p = toParts(fromParts(y, m, d, h, min));
      expect([p.year, p.month, p.day, p.hour, p.minute]).toEqual([y, m, d, h, min]);
    }
  });

  it("un día fuera de mes se desborda (31 de febrero = 3 de marzo)", () => {
    const p = toParts(fromParts(2017, 2, 31, 0, 0));
    expect([p.month, p.day]).toEqual([3, 3]);
  });

  it("edad y día lunar dentro del mes sinódico", () => {
    for (const dt of [0, 100.25, 360.5, 232.75, -50.5]) {
      const age = moonAge(dt);
      expect(age).toBeGreaterThanOrEqual(0);
      expect(age).toBeLessThan(SYNODIC_MONTH);
      expect(lunarDay(dt)).toBeGreaterThanOrEqual(1);
      expect(lunarDay(dt)).toBeLessThanOrEqual(30);
    }
  });
});
