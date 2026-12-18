// El caminante: mismos casos que `tests/run.gd::_test_walker`.

import { describe, expect, it } from "vitest";
import {
  alturaDesdeFraccion,
  alturaOjoKm,
  EYE_HEIGHT_M,
  fraccionDesdeAltura,
  MAX_ALTITUDE_M,
  MIN_ALTITUDE_M,
  metrosRealesAKm,
  paso,
  PITCH_LIMIT,
} from "../core/caminante";

describe("caminante", () => {
  it("avanzar al norte sube la latitud y deja la longitud", () => {
    const s = paso({ lat: 0, lng: 15, heading: 0, pitch: 0 }, 1, 0, 0, 0, 1, 1.5);
    expect(s.lat).toBeGreaterThan(0);
    expect(Math.abs(s.lng - 15)).toBeLessThan(1e-9);
  });

  it("avanzar al este sube la longitud", () => {
    const s = paso({ lat: 0, lng: 15, heading: 90, pitch: 0 }, 1, 0, 0, 0, 1, 1.5);
    expect(s.lng).toBeGreaterThan(15);
  });

  it("el rumbo y el cabeceo se envuelven y se acotan", () => {
    const s = paso({ lat: 0, lng: 0, heading: 350, pitch: 88 }, 0, 0, 60, 60, 1, 0);
    expect(s.heading).toBeGreaterThanOrEqual(0);
    expect(s.heading).toBeLessThan(360);
    expect(s.pitch).toBe(PITCH_LIMIT);
  });

  it("diagonal no va más rápido que recto", () => {
    const recto = paso({ lat: 0, lng: 0, heading: 0, pitch: 0 }, 1, 0, 0, 0, 1, 3);
    const diagonal = paso({ lat: 0, lng: 0, heading: 0, pitch: 0 }, 1, 1, 0, 0, 1, 3);
    const rad = (d: number) => (d * Math.PI) / 180;
    const distancia = (s: { lat: number; lng: number }) =>
      2 * Math.asin(Math.hypot(Math.sin(rad(s.lat) / 2), Math.cos(rad(s.lat / 2)) * Math.sin(rad(s.lng) / 2)));
    expect(distancia(diagonal)).toBeCloseTo(distancia(recto), 12);
  });

  it("un metro real se estira a la escala del modelo", () => {
    expect(alturaOjoKm(EYE_HEIGHT_M)).toBeCloseTo(metrosRealesAKm(1.7), 12);
    expect(metrosRealesAKm(6371000)).toBeCloseTo(20015, 6);
  });

  it("la altura va de 0 a 12 km, es reversible y prioriza las alturas bajas", () => {
    expect(alturaDesdeFraccion(0)).toBe(MIN_ALTITUDE_M);
    expect(alturaDesdeFraccion(1)).toBe(MAX_ALTITUDE_M);
    expect(alturaDesdeFraccion(0.5)).toBeLessThan(200);
    expect(alturaDesdeFraccion(0.75)).toBeLessThan(1500);
    for (const a of [0, 1.7, 5, 50, 500, 12_000]) expect(alturaDesdeFraccion(fraccionDesdeAltura(a))).toBeCloseTo(a, 6);
    expect(fraccionDesdeAltura(-5)).toBe(0);
    expect(fraccionDesdeAltura(99999)).toBe(1);
  });
});
