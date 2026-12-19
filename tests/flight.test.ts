import { describe, expect, it } from "vitest";
import { fly, flightSpeed, jumpAltitude, jumpPlan, TAKEOFF_M } from "../core/flight";

describe("vuelo", () => {
  it("despega mirando al frente y sigue el cabeceo", () => {
    let altitude = 1.7;
    for (let i = 0; i < 60; i += 1) altitude = fly(altitude, 0, false, 1 / 60).altitude;
    expect(altitude).toBeCloseTo(TAKEOFF_M, 1);
    expect(fly(100, 45, false, 1).altitude).toBeGreaterThan(130);
    expect(fly(100, -45, false, 1).altitude).toBeLessThan(70);
    expect(fly(1.7, -30, false, 1).altitude).toBe(1.7);
  });

  it("el turbo multiplica la velocidad", () => {
    expect(flightSpeed(1.7, true)).toBe(6 * flightSpeed(1.7, false));
  });

  it("el salto sale y aterriza a la misma altura", () => {
    const { seconds, peak } = jumpPlan(5000);
    expect(seconds).toBeGreaterThan(1);
    expect(jumpAltitude(1.7, peak, 0)).toBeCloseTo(1.7);
    expect(jumpAltitude(1.7, peak, 0.5)).toBeCloseTo(1.7 + peak);
    expect(jumpAltitude(1.7, peak, 1)).toBeCloseTo(1.7);
  });
});
