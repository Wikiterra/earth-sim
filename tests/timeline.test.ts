import { fromParts as fromDate, stepDate, text, withField } from "../core/dates";
// El deslizador del año, los ritmos, las lunaciones y las unidades.

import { describe, expect, it } from "vitest";
import { fromParts, toParts } from "../core/dates";
import { CYCLES, dateAtStep, dayWindow, daysPerSecond, lunation, newMoon, yearWindow, type Labels } from "../core/timeline";
import { fromKelvin, formatHeight, formatDistance, formatTemperature } from "../core/units";

const labels: Labels = { month: (m) => `m${m}` };

describe("línea de tiempo", () => {
  const date = fromParts(2024, 2, 29, 10, 37);

  it("abarca el año de la fecha, con sus doce meses", () => {
    const year = yearWindow(date, labels);
    expect(year.duration).toBe(366);
    expect(year.ticks.flatMap((m) => m.label ?? [])).toHaveLength(12);
    expect(toParts(yearWindow(fromParts(2027, 1, 1, 0, 0), labels).start).year).toBe(2027);
  });

  it("con el ciclo «Día» abarca ese día en cuartos de hora", () => {
    const day = dayWindow(date);
    expect(day.duration / day.step).toBeCloseTo(96, 6);
    expect(toParts(dateAtStep(day, date, 0))).toMatchObject({ day: 29, hour: 0 });
  });

  it("mover el deslizador cambia el día y conserva la hora", () => {
    const year = yearWindow(date, labels);
    expect(toParts(dateAtStep(year, date, 0))).toMatchObject({ month: 1, day: 1, hour: 10, minute: 37 });
  });

  it("la luna nueva coincide con la de los eclipses de Sol", () => {
    for (const [y, m, d, h, min] of [
      [2017, 8, 21, 18, 30],
      [2024, 4, 8, 18, 21],
      [2026, 8, 12, 17, 37],
    ] as const) {
      const actual = fromParts(y, m, d, h, min);
      const computed = newMoon(lunation(actual + 1));
      expect(Math.abs(computed - actual) * 1440, `${y}-${m}-${d}`).toBeLessThan(15);
    }
  });
});

describe("unidades", () => {
  it("convierte la temperatura", () => {
    expect(fromKelvin(273.15, "C")).toBeCloseTo(0, 9);
    expect(fromKelvin(373.15, "F")).toBeCloseTo(212, 9);
    expect(formatTemperature(288.15, "K")).toBe("288.1 K");
    expect(formatTemperature(288.15, "C")).toBe("15.0 °C");
  });

  it("escribe alturas y distancias en el sistema elegido", () => {
    expect(formatHeight(1.7, "metric")).toBe("1.7 m");
    expect(formatHeight(12_000, "metric")).toBe("12.00 km");
    expect(formatHeight(0.3048, "imperial")).toBe("1.0 ft");
    expect(formatDistance(1609.344 * 3, "imperial")).toBe("3.00 mi");
    expect(formatDistance(4700, "metric")).toBe("4.70 km");
  });
});

describe("reproducción", () => {
  it("cada ciclo pasa entero en sus segundos, y los largos van más deprisa", () => {
    for (const cycle of ["day", "week", "month", "year"] as const) {
      expect(daysPerSecond(cycle) * CYCLES[cycle].seconds).toBeCloseTo(CYCLES[cycle].days, 9);
    }
    expect(daysPerSecond("day")).toBeLessThan(daysPerSecond("week"));
    expect(daysPerSecond("month")).toBeLessThan(daysPerSecond("year"));
  });
});

describe("campos de la fecha", () => {
  const at = (...p: [number, number, number, number, number]) => fromDate(...p);

  it("sube y baja cada campo recortando el día al mes", () => {
    expect(text(stepDate(at(2026, 1, 31, 10, 0), "month", 1))).toBe("2026-02-28 10:00 UTC");
    expect(text(stepDate(at(2024, 2, 29, 10, 0), "year", 1))).toBe("2025-02-28 10:00 UTC");
    expect(text(stepDate(at(2026, 12, 15, 10, 0), "month", 1))).toBe("2027-01-15 10:00 UTC");
    expect(text(stepDate(at(2026, 12, 31, 23, 59), "minute", 1))).toBe("2027-01-01 00:00 UTC");
  });

  it("acota lo escrito a mano", () => {
    expect(text(withField(at(2026, 4, 10, 10, 0), "day", 31))).toBe("2026-04-30 10:00 UTC");
    expect(text(withField(at(2026, 4, 10, 10, 0), "hour", 99))).toBe("2026-04-10 23:00 UTC");
  });

});

