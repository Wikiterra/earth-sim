import { describe, expect, it } from "vitest";
import { fly, flightStep } from "../core/flight";
import { BODY_M, FLOAT_DEPTH_M, floatStep, type Dive } from "../core/water";

describe("flotación", () => {
  const run = (dive: Dive, seconds: number) => {
    let deepest = dive.depth;
    for (let t = 0; t < seconds; t += 1 / 60) {
      dive = floatStep(dive, 1 / 60);
      deepest = Math.max(deepest, dive.depth);
    }
    return { dive, deepest };
  };

  it("acaba flotando con medio cuerpo dentro", () => {
    const { dive } = run({ depth: 0, velocity: 0 }, 8);
    expect(dive.depth).toBeCloseTo(FLOAT_DEPTH_M, 2);
    expect(Math.abs(dive.velocity)).toBeLessThan(0.01);
  });

  it("al caer se sumerge entero y vuelve a subir", () => {
    const { dive, deepest } = run({ depth: 0, velocity: 9 }, 10);
    expect(deepest).toBeGreaterThan(BODY_M);
    expect(deepest).toBeLessThan(6);
    expect(dive.depth).toBeCloseTo(FLOAT_DEPTH_M, 1);
  });
});

describe("tiempo del suelo al domo", () => {
  const climb = (turbo: boolean) => {
    let speed = 0;
    let altitude = 2;
    let seconds = 0;
    const dt = 0.05;
    while (altitude < 9_000_000 && seconds < 2000) {
      speed = flightStep(speed, { throttle: 1, turbo, pitch: 90, altitude }, dt);
      altitude = fly(altitude, 90, speed, dt, 9_000_000).altitude;
      seconds += dt;
    }
    return seconds;
  };

  it("unos dos minutos con turbo y unos diez sin él", () => {
    const turbo = climb(true);
    const cruise = climb(false);
    expect(turbo).toBeGreaterThan(100);
    expect(turbo).toBeLessThan(150);
    expect(cruise).toBeGreaterThan(480);
    expect(cruise).toBeLessThan(720);
  });
});
