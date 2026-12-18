import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import header from "../data/ephemeris.json";
import demos from "../data/demos.json";
import { fromParts } from "../core/dates";
import { shiftClock } from "../core/demos";
import { compute, MODEL_SKY, useSky } from "../core/astro";
import { Ephemeris } from "../core/ephemeris";
import { jdToSim, simToJd } from "../core/natal";
import { greenwichNoon, moonPosition, nextEclipse, REAL_SKY, sunLongitude, YEARS } from "../core/solar";

const bin = readFileSync(new URL("../data/ephemeris.bin", import.meta.url));
const oracle = new Ephemeris(header, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe("cielo real", () => {
  it("sigue a JPL entre los años comprobados", () => {
    const worst = { sun: 0, moonLon: 0, moonLat: 0 };
    const from = simToJd(fromParts(YEARS.first, 1, 1, 0, 0));
    const to = simToJd(fromParts(YEARS.last, 12, 30, 0, 0));
    for (let jd = from; jd <= to; jd += 17.3) {
      const sun = oracle.position("sun", jd)!;
      const moon = oracle.position("moon", jd)!;
      const mine = moonPosition(jd);
      worst.sun = Math.max(worst.sun, gap(sunLongitude(jd), sun.lon));
      worst.moonLon = Math.max(worst.moonLon, gap(mine.lon, moon.lon));
      worst.moonLat = Math.max(worst.moonLat, Math.abs(mine.lat - moon.lat));
    }
    // 0,004° del Sol son 1 s de reloj; la Luna mide 0,5°.
    expect(worst.sun).toBeLessThan(0.008);
    expect(worst.moonLon).toBeLessThan(0.06);
    expect(worst.moonLat).toBeLessThan(0.03);
  });

  /** Instante en que el Sol cruza el meridiano 0°, en segundos desde las 00:00 UTC. */
  function transit(year: number, month: number, day: number): number {
    const noon = fromParts(year, month, day, 12, 0);
    let t = noon;
    for (let i = 0; i < 4; i += 1) {
      const sub = compute(t, 0, 0, "sphere", 1, 9000, 5000).SunSubPoint as { lng: number };
      t += sub.lng / 360;
    }
    return (t - noon) * 86400 + 43200;
  }

  it("cruza Greenwich cuando manda la ecuación del tiempo", () => {
    useSky(REAL_SKY);
    try {
      const hms = (h: number, m: number, s: number) => h * 3600 + m * 60 + s;
      expect(Math.abs(transit(2028, 9, 22) - hms(11, 52, 31))).toBeLessThan(8);
      // Extremos del año: febrero atrasa ~14 min y noviembre adelanta ~16.
      expect(Math.abs(transit(2026, 2, 11) - hms(12, 14, 12))).toBeLessThan(30);
      expect(Math.abs(transit(2026, 11, 3) - hms(11, 43, 34))).toBeLessThan(30);
    } finally {
      useSky(MODEL_SKY);
    }
  });

  it("pone el Sol y la Luna juntos en el eclipse del 21.8.2017", () => {
    const jd = simToJd(fromParts(2017, 8, 21, 18, 26));
    expect(gap(sunLongitude(jd), moonPosition(jd).lon)).toBeLessThan(0.6);
    expect(Math.abs(moonPosition(jd).lat)).toBeLessThan(0.6);
    expect(jdToSim(jd)).toBeCloseTo(232.768, 2);
  });

  it("da el mediodía solar de Greenwich", () => {
    const t = greenwichNoon(fromParts(2028, 9, 22, 3, 0));
    expect(Math.abs((t - Math.floor(t)) * 86400 - (11 * 3600 + 52 * 60 + 32))).toBeLessThan(2);
  });

  it("recorre los eclipses conocidos sin inventar ni saltarse ninguno", () => {
    const found: string[] = [];
    let t = fromParts(2024, 1, 1, 0, 0);
    while (found.length < 12) {
      const e = nextEclipse(t)!;
      found.push(`${e.kind} ${new Date((e.time + 17167) * 86_400_000).toISOString().slice(0, 10)}`);
      t = e.time;
    }
    // Catálogo de la NASA, sin los lunares penumbrales.
    expect(found).toEqual([
      "solar 2024-04-08", "lunar 2024-09-18", "solar 2024-10-02", "lunar 2025-03-14",
      "solar 2025-03-29", "lunar 2025-09-07", "solar 2025-09-21", "solar 2026-02-17",
      "lunar 2026-03-03", "solar 2026-08-12", "lunar 2026-08-28", "solar 2027-02-06",
    ]);
  });

  it("corre las horas de la demo del equinoccio para que el Sol se ponga al oeste", () => {
    const at = fromParts(2017, 3, 20, 12, 0);
    const shifted = shiftClock(demos.demos[2]!, greenwichNoon(at) - at);
    // 17:54 del Sol medio es 18:01 del reloj con el Sol real.
    const sunset = fromParts(2017, 3, 20, 17, 54) + (greenwichNoon(at) - at);
    useSky(REAL_SKY);
    try {
      const sun = compute(sunset, 0, 0, "sphere", 1, 9000, 5000).SunAnglesGlobe as { elevation: number };
      expect(Math.abs(sun.elevation)).toBeLessThan(2);
    } finally {
      useSky(MODEL_SKY);
    }
    expect(JSON.stringify(shifted)).not.toBe(JSON.stringify(demos.demos[2]));
  });
});
