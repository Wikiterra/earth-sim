import { describe, expect, it } from "vitest";
import { HAZE_EXTINCTION, KELVIN_TAN, wake } from "../core/water";

describe("agua y aire", () => {
  it("la estela solo sale volando deprisa y a ras", () => {
    expect(wake(80, 3).strength).toBeGreaterThan(0.8);
    expect(wake(80, 100).strength).toBe(0);
    expect(wake(2, 3).strength).toBe(0);
  });

  it("usa el ángulo de Kelvin y la extinción de Koschmieder", () => {
    expect((Math.atan(KELVIN_TAN) * 180) / Math.PI).toBeCloseTo(19.47, 2);
    expect(Math.exp(-HAZE_EXTINCTION)).toBeCloseTo(0.02, 9);
  });
});
