import { describe, expect, it } from "vitest";
import {
  AIRBORNE_M,
  fallStep,
  flightStep,
  fly,
  soundSpeed,
  moveMode,
  TAKEOFF_M,
  TAKEOFF_PITCH,
  takesOff,
  TERMINAL_MPS,
  type Thrust,
} from "../core/flight";
import { EYE_HEIGHT_M, MAX_ALTITUDE_M } from "../core/walker";
import { isSupersonic, speedIntensity } from "../world/speed-effects";

describe("vuelo", () => {
  it("despega mirando al frente y sigue el cabeceo", () => {
    let altitude = 1.7;
    for (let i = 0; i < 60; i += 1) altitude = fly(altitude, 0, 12, 1 / 60).altitude;
    expect(altitude).toBeCloseTo(TAKEOFF_M, 1);
    expect(fly(100, 45, 50, 1).altitude).toBeGreaterThan(130);
    expect(fly(100, -45, 50, 1).altitude).toBeLessThan(70);
    expect(fly(1.7, -30, 20, 1).altitude).toBe(1.7);
  });

  const run = (seconds: number, over: Partial<Thrust> = {}, from = 0) => {
    let speed = from;
    const thrust: Thrust = { throttle: 1, turbo: false, pitch: 0, altitude: 0, ...over };
    for (let i = 0; i < seconds * 60; i += 1) speed = flightStep(speed, thrust, 1 / 60);
    return speed;
  };

  it("acelera con inercia hasta que el arrastre iguala al empuje", () => {
    expect(run(1)).toBeLessThan(20);
    expect(run(60)).toBeCloseTo(65, 0);
    expect(run(60, { turbo: true })).toBeCloseTo(480, 0);
    expect(run(8, { turbo: true })).toBeGreaterThan(soundSpeed(0));
  });

  it("subir frena, picar acelera y el aire fino deja correr más", () => {
    expect(run(60, { pitch: 30 })).toBeLessThan(run(60));
    expect(run(60, { pitch: -30 })).toBeGreaterThan(run(60));
    expect(run(60, { altitude: 20_000 })).toBeGreaterThan(2 * run(60));
    expect(soundSpeed(0)).toBeCloseTo(340.3, 0);
    expect(soundSpeed(11_000)).toBeCloseTo(295.1, 0);
  });

  it("sin avance frena hasta flotar y atrás retrocede", () => {
    expect(run(30, { throttle: 0 }, 400)).toBe(0);
    expect(run(5, { throttle: -1 })).toBe(-15);
  });

  it("la caída no pasa de la velocidad límite", () => {
    let vy = 0;
    for (let i = 0; i < 1800; i += 1) vy = fallStep(vy, 1 / 60);
    expect(vy).toBeCloseTo(-TERMINAL_MPS, 1);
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
    expect(fly(99_000, 60, 5000, 5).altitude).toBe(MAX_ALTITUDE_M);
    expect(fly(MAX_ALTITUDE_M, 60, 100, 1).altitude).toBe(MAX_ALTITUDE_M);
  });

  it("la estela de velocidad solo se enciende volando y el pulso supersónico pasa de Mach 1", () => {
    expect(speedIntensity(false, true, 500)).toBe(0);
    expect(speedIntensity(true, false, 20)).toBe(0);
    expect(speedIntensity(true, false, 100)).toBeGreaterThan(0.2);
    expect(speedIntensity(true, true, 100)).toBeGreaterThan(speedIntensity(true, false, 100));
    expect(isSupersonic(343)).toBe(true);
    expect(isSupersonic(300)).toBe(false);
    expect(isSupersonic(300, 295)).toBe(true);
  });

});
