import { describe, expect, it } from "vitest";
import {
  AIRBORNE_M,
  fly,
  flightSpeed,
  jumpAltitude,
  jumpPlan,
  moveMode,
  TAKEOFF_M,
  TAKEOFF_PITCH,
  takesOff,
} from "../core/flight";
import { EYE_HEIGHT_M, MAX_ALTITUDE_M } from "../core/walker";
import { isSupersonic, speedIntensity } from "../world/speed-effects";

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

  it("en el suelo se anda en 2D y en el aire se vuela en 3D", () => {
    expect(moveMode(EYE_HEIGHT_M)).toBe("ground");
    expect(moveMode(AIRBORNE_M)).toBe("ground");
    expect(moveMode(AIRBORNE_M + 0.01)).toBe("air");
    expect(moveMode(50_000)).toBe("air");
  });

  it("despega solo avanzando con turbo o mirando hacia arriba", () => {
    const ground = EYE_HEIGHT_M;
    expect(takesOff(ground, 0, 1, true)).toBe(true);
    expect(takesOff(ground, TAKEOFF_PITCH, 1, false)).toBe(true);
    expect(takesOff(ground, 0, 1, false)).toBe(false);
    expect(takesOff(ground, -30, 1, true)).toBe(true);
    expect(takesOff(ground, 45, 0, true)).toBe(false);
    expect(takesOff(ground, 45, -1, true)).toBe(false);
    expect(takesOff(AIRBORNE_M + 1, 45, 1, true)).toBe(false);
  });

  it("el techo de vuelo son 100 km", () => {
    expect(MAX_ALTITUDE_M).toBe(100_000);
    expect(fly(99_000, 60, true, 5).altitude).toBe(MAX_ALTITUDE_M);
    expect(fly(MAX_ALTITUDE_M, 60, false, 1).altitude).toBe(MAX_ALTITUDE_M);
  });

  it("la estela de velocidad solo se enciende volando y el pulso supersónico pasa de Mach 1", () => {
    expect(speedIntensity(false, true, 500)).toBe(0);
    expect(speedIntensity(true, false, 20)).toBe(0);
    expect(speedIntensity(true, false, 100)).toBeGreaterThan(0.2);
    expect(speedIntensity(true, true, 100)).toBeGreaterThan(speedIntensity(true, false, 100));
    expect(isSupersonic(false, 343)).toBe(true);
    expect(isSupersonic(false, 100)).toBe(false);
    expect(isSupersonic(true, 80)).toBe(true);
  });

  it("el salto sale y aterriza a la misma altura", () => {
    const { seconds, peak } = jumpPlan(5000);
    expect(seconds).toBeGreaterThan(1);
    expect(jumpAltitude(1.7, peak, 0)).toBeCloseTo(1.7, 9);
    expect(jumpAltitude(1.7, peak, 0.5)).toBeCloseTo(1.7 + peak);
    expect(jumpAltitude(1.7, peak, 1)).toBeCloseTo(1.7, 9);
  });
});
