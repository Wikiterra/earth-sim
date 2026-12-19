import { describe, expect, it } from "vitest";
import { compare } from "../core/compare";

describe("globo y disco", () => {
  const r = compare({
    lat: 40, lng: 0, heading: 0, eyeHeight: 1.7, k: 0.13, distance: 40_000, size: 300,
    sun: { azimuth: 180, elevation: -30 }, celest: { lat: -20, lng: 180 }, rotation: 0, domeSize: 1, domeHeight: 9000,
  });

  it("solo el globo tapa la base del objetivo", () => {
    expect(r.globe.hidden).toBeGreaterThan(50);
    expect(r.disc.hidden).toBe(0);
    expect(r.disc.horizon).toBeGreaterThan(r.globe.horizon * 100);
  });

  it("de noche en el globo, el Sol del disco sigue sobre el horizonte", () => {
    expect(r.globe.sun.elevation).toBeLessThan(0);
    expect(r.disc.sun.elevation).toBeGreaterThan(0);
  });
});
