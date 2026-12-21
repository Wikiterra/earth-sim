// El caminante: mismos casos que `tests/run.gd::_test_walker`.

import { describe, expect, it } from "vitest";
import {
  altitudeFromFraction,
  eyeHeightKm,
  EYE_HEIGHT_M,
  fractionFromAltitude,
  ceilingAltitude,
  MAX_ALTITUDE_M,
  MIN_ALTITUDE_M,
  realMetersToKm,
  step,
  PITCH_LIMIT,
} from "../core/walker";

describe("caminante", () => {
  it("avanzar al norte sube la latitud y deja la longitud", () => {
    const s = step({ lat: 0, lng: 15, heading: 0, pitch: 0 }, 1, 0, 0, 0, 1, 1.5);
    expect(s.lat).toBeGreaterThan(0);
    expect(Math.abs(s.lng - 15)).toBeLessThan(1e-9);
  });

  it("avanzar al este sube la longitud", () => {
    const s = step({ lat: 0, lng: 15, heading: 90, pitch: 0 }, 1, 0, 0, 0, 1, 1.5);
    expect(s.lng).toBeGreaterThan(15);
  });

  it("el rumbo y el cabeceo se envuelven y se acotan", () => {
    const s = step({ lat: 0, lng: 0, heading: 350, pitch: 88 }, 0, 0, 60, 60, 1, 0);
    expect(s.heading).toBeGreaterThanOrEqual(0);
    expect(s.heading).toBeLessThan(360);
    expect(s.pitch).toBe(PITCH_LIMIT);
  });

  it("diagonal no va más rápido que recto", () => {
    const straight = step({ lat: 0, lng: 0, heading: 0, pitch: 0 }, 1, 0, 0, 0, 1, 3);
    const diagonal = step({ lat: 0, lng: 0, heading: 0, pitch: 0 }, 1, 1, 0, 0, 1, 3);
    const rad = (d: number) => (d * Math.PI) / 180;
    const distance = (s: { lat: number; lng: number }) =>
      2 * Math.asin(Math.hypot(Math.sin(rad(s.lat) / 2), Math.cos(rad(s.lat / 2)) * Math.sin(rad(s.lng) / 2)));
    expect(distance(diagonal)).toBeCloseTo(distance(straight), 12);
  });

  it("un metro real se estira a la escala del modelo", () => {
    expect(eyeHeightKm(EYE_HEIGHT_M)).toBeCloseTo(realMetersToKm(1.7), 12);
    expect(realMetersToKm(6371000)).toBeCloseTo(20015, 6);
  });

  it("la altura va de 0 al máximo del domo, es reversible y prioriza las alturas bajas", () => {
    expect(MAX_ALTITUDE_M).toBe(20_015_000);
    expect(altitudeFromFraction(0)).toBe(MIN_ALTITUDE_M);
    expect(altitudeFromFraction(1)).toBe(MAX_ALTITUDE_M);
    expect(altitudeFromFraction(0.5)).toBeLessThan(7000);
    expect(altitudeFromFraction(0.75)).toBeLessThan(400_000);
    for (const a of [0, 1.7, 5, 50, 500, 12_000, 100_000]) expect(altitudeFromFraction(fractionFromAltitude(a))).toBeCloseTo(a, 6);
    expect(fractionFromAltitude(-5)).toBe(0);
    expect(fractionFromAltitude(999_999_999)).toBe(1);
  });
});

describe("techo del cielo", () => {
  it("es la superficie del domo: plana, esférica o semiesférica", () => {
    expect(ceilingAltitude("sphere", 40, 1, 9000, 20015)).toBe(9_000_000);
    expect(ceilingAltitude("rect", -40, 1, 9000, 20015)).toBe(9_000_000);
    expect(ceilingAltitude("disc", 90, 1, 9000, 20015)).toBe(9_000_000);
    expect(ceilingAltitude("disc", 0, 1, 9000, 20015)).toBeCloseTo(9_000_000 * Math.sqrt(0.75), 0);
    expect(ceilingAltitude("disc", -90, 1, 9000, 20015)).toBe(1000);
  });
});
