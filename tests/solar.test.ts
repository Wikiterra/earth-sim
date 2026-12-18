import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import header from "../data/ephemeris.json";
import { fromParts } from "../core/dates";
import { compute, MODEL_SKY, useSky } from "../core/astro";
import { Ephemeris } from "../core/ephemeris";
import { jdToSim, simToJd } from "../core/natal";
import { moonPosition, REAL_SKY, sunLongitude, YEARS } from "../core/solar";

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
});
