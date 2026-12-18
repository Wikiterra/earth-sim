import { describe, expect, it } from "vitest";
import { RADIUS_FE, coordToLatLng, earthRotAngle, rotZ } from "../core/astro";
import {
  bezier,
  clipAboveGround,
  domeGrid,
  domeLatitude,
  earthRay,
  earthRays,
  lifted,
  personalDomePoint,
  poleMark,
  sampleStars,
  surfaceBasis,
  track,
} from "../core/diagrama";
import { latLngToScene, type Punto } from "../core/geometria-mundo";

const cerca = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

describe("diagrama", () => {
  it("el domo tiene 12 paralelos y 24 meridianos", () => {
    const lineas = domeGrid(1, 9000);
    expect(lineas).toHaveLength(12 + 24);
    for (const p of domeLatitude(0, 1, 9000)) {
      expect(cerca(Math.hypot(p[0], p[1]), RADIUS_FE / 2, 1e-6)).toBe(true);
    }
  });

  it("la órbita del sol y la luna pasan por la posición del cuerpo dentro del domo", () => {
    for (const sol of [true, false]) {
      const line = track(sol, 360.5, "disc", 1, 9000);
      expect(line.length).toBe(721);
      const zmax = Math.max(...line.map((p) => p[2]));
      expect(zmax).toBeLessThanOrEqual(9000 + 1e-6);
      expect(zmax).toBeGreaterThan(0);
      const first = line[0] ?? [0, 0, 0];
      const last = line[line.length - 1] ?? [0, 0, 0];
      expect(Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2])).toBeLessThan(1e-6);
    }
  });

  it("recorta las líneas por debajo del suelo y corta el segmento en z = 0", () => {
    const piezas = clipAboveGround([
      [-1, 0, 1],
      [1, 0, -1],
      [2, 0, -1],
      [3, 0, 1],
    ]);
    expect(piezas).toHaveLength(2);
    expect(piezas[0]?.[piezas[0].length - 1]?.[2]).toBe(0);
    expect(piezas[1]?.[0]?.[2]).toBe(0);
  });

  it("el domo personal se centra en el observador y mira al cielo local", () => {
    const obs = latLngToScene("disc", RADIUS_FE, 0, 15);
    const rot = earthRotAngle(360.5);
    // El cenit local (x = radio en el globo local) pasado a celeste y a lat/lng.
    const celeste = rotZ([5000, 0, 0], 15 + rot);
    const ll = coordToLatLng(celeste);
    const cenit = personalDomePoint(ll.lat, ll.lng, 0, 15, rot, obs, 5000);
    expect(Math.hypot(cenit[0] - obs[0], cenit[1] - obs[1], cenit[2] - obs[2])).toBeCloseTo(5000, 3);
    expect(cenit[2]).toBeGreaterThan(obs[2] + 4900);
  });

  it("las estrellas de muestra son 73 (6x12 y la polar)", () => {
    const stars = sampleStars();
    expect(stars).toHaveLength(73);
    expect(stars.filter((s) => s.big).length).toBe(19);
    expect(stars.at(-1)).toEqual({ lat: 90, lng: 0, hue: 1, big: true });
  });

  it("los rayos de la Tierra no son vacíos y ShowManyRays cruza más", () => {
    const rot = earthRotAngle(82.5);
    const celest: Punto = [1, 0, 0];
    const uno = earthRay(0, 15, celest, rot, "disc", 1, 9000, 5000, 1);
    expect(uno.length).toBe(17);
    expect(bezier([0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 0, 0], 4)).toHaveLength(5);
    const pocos = earthRays(celest, rot, "disc", 1, 9000, 5000, 1, false);
    const muchos = earthRays(celest, rot, "disc", 1, 9000, 5000, 1, true);
    expect(pocos.length).toBeGreaterThan(0);
    expect(muchos.length).toBeGreaterThan(pocos.length);
    // El antípoda queda bajo el horizonte.
    expect(earthRay(0, 195, celest, rot, "disc", 1, 9000, 5000, 1)).toEqual([]);
  });

  it("la rejilla levantada y las marcas de polo y base tangente", () => {
    const lines = lifted([[[1, 0, 0]]], "disc");
    expect(lines[0]?.[0]?.[2]).toBe(20);
    expect(lifted([[[RADIUS_FE, 0, 0]]], "sphere")[0]?.[0]?.[0]).toBeCloseTo(RADIUS_FE + 20, 6);
    const base = surfaceBasis("disc", 40, 10);
    expect(Math.hypot(base.n[0], base.n[1], base.n[2])).toBeCloseTo(1, 6);
    expect(Math.hypot(base.e[0], base.e[1], base.e[2])).toBeCloseTo(1, 6);
    expect(Math.abs(base.n[0] * base.e[0] + base.n[1] * base.e[1] + base.n[2] * base.e[2])).toBeLessThan(1e-2);
    const marca = poleMark("disc", 90);
    expect(marca).toHaveLength(2);
    expect(cerca(marca[0]?.[0]?.[2] ?? 0, 0)).toBe(true);
  });
});
