// Las tres formas del mundo, con los mismos casos que la suite de Godot
// (`tests/run.gd::_test_world_geometry` y `_test_mesh_point`).
//
// Es la prueba de que el cambio disco / rectángulo / esfera es la matemática de
// `core/world_geometry.gd` y no tres escenas distintas: la misma función
// devuelve el punto en la forma pedida.

import { describe, expect, it } from "vitest";
import {
  SHAPES,
  GRID_LAT,
  GRID_LNG,
  latLngToScene,
  meshCell,
  meshNode,
  meshPoint,
  wrapLng,
} from "../core/world-geometry";

const RADIUS = 2;
const RADIUS_FE_KM = 20015; // km, el mismo radio de mundo que usa la app

const dist = (a: number[], b: number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

describe("formas del mundo", () => {
  it("son exactamente tres, con los nombres del oráculo", () => {
    expect(SHAPES).toEqual(["disc", "rect", "sphere"]);
  });

  it("disc: el polo norte es el centro y el polo sur el borde", () => {
    const north = latLngToScene("disc", RADIUS, 90, 0);
    expect(Math.abs(north[0])).toBeLessThan(1e-12);
    expect(Math.abs(north[1])).toBeLessThan(1e-12);
    expect(latLngToScene("disc", RADIUS, -90, 0)[0]).toBeCloseTo(RADIUS, 12);
  });

  it("rect: esquinas y antimeridiano opuesto", () => {
    const ne = latLngToScene("rect", RADIUS, 90, 180);
    expect(ne[0]).toBeCloseTo(-RADIUS / 2, 12);
    expect(ne[1]).toBeCloseTo(RADIUS, 12);
    expect(latLngToScene("rect", RADIUS, 0, -180)[1]).toBeCloseTo(-RADIUS, 12);
  });

  it("sphere: el polo norte está en +z", () => {
    expect(latLngToScene("sphere", RADIUS, 90, 37)[2]).toBeCloseTo(RADIUS, 12);
    expect(latLngToScene("sphere", RADIUS, -90, 0)[2]).toBeCloseTo(-RADIUS, 12);
  });

  it("acota la latitud y envuelve la longitud", () => {
    expect(Math.abs(latLngToScene("disc", RADIUS, 200, 0)[0])).toBeLessThan(1e-12);
    expect(wrapLng(190)).toBe(-170);
    expect(wrapLng(-180)).toBe(180);
  });

  it("en los mundos planos la malla es la superficie", () => {
    for (const forma of ["disc", "rect"] as const) {
      expect(meshPoint(forma, RADIUS_FE_KM, 12.3, 45.6)).toEqual(latLngToScene(forma, RADIUS_FE_KM, 12.3, 45.6));
    }
  });

  it("en la esfera la malla son facetas: exacta en los nodos, por dentro entre ellos", () => {
    expect(dist(meshPoint("sphere", RADIUS_FE_KM, 30, 40), latLngToScene("sphere", RADIUS_FE_KM, 30, 40))).toBeLessThan(1e-6);
    const sag = RADIUS_FE_KM - dist(meshPoint("sphere", RADIUS_FE_KM, 31, 41), [0, 0, 0]);
    expect(sag).toBeGreaterThan(0.5);
    expect(sag).toBeLessThan(8);
  });

  it("la superficie es continua al cruzar la diagonal y los bordes de una celda", () => {
    const pairs: Array<[number[], number[]]> = [
      [
        [30.999, 40.999],
        [31.001, 41.001],
      ],
      [
        [31.5, 41.9999],
        [31.5, 42.0001],
      ],
      [
        [29.9999, 40.5],
        [30.0001, 40.5],
      ],
    ];
    for (const [a, b] of pairs) {
      expect(dist(meshPoint("sphere", RADIUS_FE_KM, a[0] ?? 0, a[1] ?? 0), meshPoint("sphere", RADIUS_FE_KM, b[0] ?? 0, b[1] ?? 0))).toBeLessThan(1);
    }
  });

  it("la malla no se rompe en polos ni en el antimeridiano", () => {
    for (const [lat, lng] of [
      [90, 0],
      [-90, 0],
      [0, 180],
      [0, -180],
      [45, 190],
    ]) {
      const p = meshPoint("sphere", RADIUS_FE_KM, lat ?? 0, lng ?? 0);
      for (const c of p) expect(Number.isFinite(c)).toBe(true);
      expect(dist(p, [0, 0, 0])).toBeGreaterThan(RADIUS_FE_KM - 8);
    }
  });

  it("la celda y sus nodos cuadran con la rejilla", () => {
    const [i, j, fx, fy] = meshCell(31, 41);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(GRID_LNG);
    expect(j).toBeGreaterThanOrEqual(0);
    expect(j).toBeLessThan(GRID_LAT);
    expect(fx).toBeGreaterThanOrEqual(0);
    expect(fx).toBeLessThanOrEqual(1);
    expect(fy).toBeGreaterThanOrEqual(0);
    expect(fy).toBeLessThanOrEqual(1);
    // El nodo (i, j) está al noroeste de la celda: lat = 90 - j*2, lng = -180 + i*2.
    const node = meshNode("sphere", RADIUS, i, j);
    expect(node).toEqual(latLngToScene("sphere", RADIUS, 90 - (j * 180) / GRID_LAT, -180 + (i * 360) / GRID_LNG));
  });
});

describe("medidas del disco (mapa de Gleason)", () => {
  const radial = (lat: number) => {
    const [x, y] = latLngToScene("disc", 20015, lat, 0);
    return Math.hypot(x, y);
  };
  it("del polo norte al borde hay media circunferencia: π × 6.371 km = 20.015 km", () => {
    expect(radial(90)).toBe(0);
    expect(Math.abs(radial(-90) - Math.PI * 6371)).toBeLessThan(1);
    expect(Math.abs(radial(0) - (Math.PI * 6371) / 2)).toBeLessThan(1);
    // Equidistante: cada grado de latitud mide lo mismo que en la esfera real (111,19 km).
    expect(Math.abs(radial(10) - radial(11) - (Math.PI * 6371) / 180)).toBeLessThan(0.01);
  });
});
