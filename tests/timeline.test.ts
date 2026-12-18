import { fromParts as fromDate, stepDate, text, withField } from "../core/dates";
// Ventanas del deslizador, lunaciones y unidades.

import { describe, expect, it } from "vitest";
import { fromParts, toParts } from "../core/dates";
import { DEFAULT_SPEED, SPEEDS, shiftWindow, dateAtStep, lunation, newMoon, timeWindow, VIEWS, wrapInWindow, VIEW_SPEEDS, type Labels } from "../core/timeline";
import { fromKelvin, formatHeight, formatDistance, formatTemperature } from "../core/units";

const labels: Labels = { month: (m) => `m${m}`, weekday: (d) => `d${d}` };

describe("línea de tiempo", () => {
  const date = fromParts(2024, 2, 29, 10, 37);

  it("cada ventana contiene la fecha y el paso cero es su inicio", () => {
    for (const view of VIEWS) {
      const v = timeWindow(view, date, labels);
      expect(date, view).toBeGreaterThanOrEqual(v.start);
      expect(date, view).toBeLessThan(v.start + v.duration);
      for (const m of v.ticks) expect(m.offset).toBeLessThanOrEqual(v.duration + 1e-9);
    }
  });

  it("parte la hora en minutos, el día en horas y el año en meses", () => {
    expect(timeWindow("hour", date, labels).ticks).toHaveLength(61);
    expect(timeWindow("day", date, labels).ticks).toHaveLength(25);
    const year = timeWindow("year", date, labels);
    expect(year.duration).toBe(366);
    expect(year.ticks.flatMap((m) => m.label ?? [])).toHaveLength(12);
  });

  it("una hora en punto pertenece a su hora y la semana empieza en lunes", () => {
    const onTheHour = fromParts(2026, 12, 18, 10, 0);
    expect(toParts(timeWindow("hour", onTheHour, labels).start).hour).toBe(10);
    const monday = toParts(timeWindow("week", onTheHour, labels).start);
    // El 18.12.2026 es viernes.
    expect([monday.month, monday.day, monday.hour]).toEqual([12, 14, 0]);
  });

  it("mover el deslizador conserva lo más fino que el paso", () => {
    const year = timeWindow("year", date, labels);
    expect(toParts(dateAtStep(year, date, 0))).toMatchObject({ month: 1, day: 1, hour: 10, minute: 37 });
    const clockText = timeWindow("hour", date, labels);
    expect(toParts(dateAtStep(clockText, date, 59))).toMatchObject({ hour: 10, minute: 59 });
  });

  it("‹ y › saltan una ventana entera", () => {
    expect(toParts(shiftWindow("year", date, 1))).toMatchObject({ year: 2025, month: 2, day: 28 });
    expect(toParts(shiftWindow("week", date, -1))).toMatchObject({ month: 2, day: 22 });
    expect(lunation(shiftWindow("moon", date, 1))).toBe(lunation(date) + 1);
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
  const date = fromParts(2024, 3, 10, 12, 0);

  it("las velocidades van de menor a mayor y cada vista tiene la suya", () => {
    for (const [i, s] of SPEEDS.entries()) if (i > 0) expect(s.days).toBeGreaterThan(SPEEDS[i - 1]!.days);
    for (const view of VIEWS) expect(SPEEDS[DEFAULT_SPEED[view]]).toBeDefined();
  });

  it("en bucle, salir por un extremo entra por el otro", () => {
    const v = timeWindow("day", date, labels);
    expect(wrapInWindow(v, date)).toBe(date);
    expect(wrapInWindow(v, v.start + v.duration + 0.25)).toBeCloseTo(v.start + 0.25, 9);
    expect(wrapInWindow(v, v.start - 0.25)).toBeCloseTo(v.start + 0.75, 9);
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

  it("ofrece en cada vista su velocidad por defecto", () => {
    for (const v of VIEWS) expect(VIEW_SPEEDS[v]).toContain(DEFAULT_SPEED[v]);
  });
});

