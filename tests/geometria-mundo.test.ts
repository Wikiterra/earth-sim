// Las tres formas del mundo, con los mismos casos que la suite de Godot
// (`tests/run.gd::_test_world_geometry` y `_test_mesh_point`).
//
// Es la prueba de que el cambio disco / rectángulo / esfera es la matemática de
// `core/world_geometry.gd` y no tres escenas distintas: la misma función
// devuelve el punto en la forma pedida.

import { describe, expect, it } from "vitest";
import {
  FORMAS,
  GRID_LAT,
  GRID_LNG,
  latLngToScene,
  meshCell,
  meshNode,
  meshPoint,
  wrapLng,
} from "../core/geometria-mundo";

const RADIO = 2;
const RADIO_FE = 20015; // km, el mismo radio de mundo que usa la app

const dist = (a: number[], b: number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

describe("formas del mundo", () => {
  it("son exactamente tres, con los nombres del oráculo", () => {
    expect(FORMAS).toEqual(["disc", "rect", "sphere"]);
  });

  it("disc: el polo norte es el centro y el polo sur el borde", () => {
    const norte = latLngToScene("disc", RADIO, 90, 0);
    expect(Math.abs(norte[0])).toBeLessThan(1e-12);
    expect(Math.abs(norte[1])).toBeLessThan(1e-12);
    expect(latLngToScene("disc", RADIO, -90, 0)[0]).toBeCloseTo(RADIO, 12);
  });

  it("rect: esquinas y antimeridiano opuesto", () => {
    const ne = latLngToScene("rect", RADIO, 90, 180);
    expect(ne[0]).toBeCloseTo(-RADIO / 2, 12);
    expect(ne[1]).toBeCloseTo(RADIO, 12);
    expect(latLngToScene("rect", RADIO, 0, -180)[1]).toBeCloseTo(-RADIO, 12);
  });

  it("sphere: el polo norte está en +z", () => {
    expect(latLngToScene("sphere", RADIO, 90, 37)[2]).toBeCloseTo(RADIO, 12);
    expect(latLngToScene("sphere", RADIO, -90, 0)[2]).toBeCloseTo(-RADIO, 12);
  });

  it("acota la latitud y envuelve la longitud", () => {
    expect(Math.abs(latLngToScene("disc", RADIO, 200, 0)[0])).toBeLessThan(1e-12);
    expect(wrapLng(190)).toBe(-170);
    expect(wrapLng(-180)).toBe(180);
  });

  it("en los mundos planos la malla es la superficie", () => {
    for (const forma of ["disc", "rect"] as const) {
      expect(meshPoint(forma, RADIO_FE, 12.3, 45.6)).toEqual(latLngToScene(forma, RADIO_FE, 12.3, 45.6));
    }
  });

  it("en la esfera la malla son facetas: exacta en los nodos, por dentro entre ellos", () => {
    expect(dist(meshPoint("sphere", RADIO_FE, 30, 40), latLngToScene("sphere", RADIO_FE, 30, 40))).toBeLessThan(1e-6);
    const hundimiento = RADIO_FE - dist(meshPoint("sphere", RADIO_FE, 31, 41), [0, 0, 0]);
    expect(hundimiento).toBeGreaterThan(0.5);
    expect(hundimiento).toBeLessThan(8);
  });

  it("la superficie es continua al cruzar la diagonal y los bordes de una celda", () => {
    const pares: Array<[number[], number[]]> = [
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
    for (const [a, b] of pares) {
      expect(dist(meshPoint("sphere", RADIO_FE, a[0] ?? 0, a[1] ?? 0), meshPoint("sphere", RADIO_FE, b[0] ?? 0, b[1] ?? 0))).toBeLessThan(1);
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
      const p = meshPoint("sphere", RADIO_FE, lat ?? 0, lng ?? 0);
      for (const c of p) expect(Number.isFinite(c)).toBe(true);
      expect(dist(p, [0, 0, 0])).toBeGreaterThan(RADIO_FE - 8);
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
    const nodo = meshNode("sphere", RADIO, i, j);
    expect(nodo).toEqual(latLngToScene("sphere", RADIO, 90 - (j * 180) / GRID_LAT, -180 + (i * 360) / GRID_LNG));
  });
});
