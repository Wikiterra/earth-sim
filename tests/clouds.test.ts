import { describe, expect, it } from "vitest";
import { cloudCover, cloudsAround } from "../core/clouds";

describe("nubes geográficas", () => {
  it("la cobertura va de 0 a 1, sin costura en el antimeridiano", () => {
    for (let lat = -80; lat <= 80; lat += 20) {
      expect(cloudCover(lat, 180)).toBeCloseTo(cloudCover(lat, -180), 6);
      for (let lng = -180; lng < 180; lng += 30) {
        const c = cloudCover(lat, lng);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }
    }
  });

  it("un mismo sitio tiene las mismas nubes, y se acercan al avanzar", () => {
    const here = cloudsAround(10, 20, 6);
    expect(here.length).toBeGreaterThan(0);
    expect(cloudsAround(10, 20, 6)).toEqual(here);
    const moved = cloudsAround(10.001, 20, 6);
    const same = moved.find((c) => Math.abs(c.wide - here[here.length >> 1]!.wide) < 1e-9)!;
    expect(same.z - here[here.length >> 1]!.z).toBeCloseTo(111.195, 0);
  });
});
