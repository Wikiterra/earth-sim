import { describe, expect, it } from "vitest";
import { RADIUS_FE, coordToLatLng, earthRotAngle, rotZ } from "../core/astro";
import {
  bezier,
  clipAboveGround,
  clipInside,
  domeGrid,
  domeLatitude,
  earthRay,
  earthRays,
  insideWorld,
  lifted,
  personalDomeGrid,
  personalDomePoint,
  poleMark,
  sampleStars,
  surfaceBasis,
  track,
} from "../core/diagram";
import { latLngToScene, type ModelPoint } from "../core/world-geometry";

const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

describe("diagrama", () => {
  it("el domo tiene 12 paralelos y 24 meridianos", () => {
    const lineList = domeGrid(1, 9000);
    expect(lineList).toHaveLength(12 + 24);
    for (const p of domeLatitude(0, 1, 9000)) {
      expect(near(Math.hypot(p[0], p[1]), RADIUS_FE / 2, 1e-6)).toBe(true);
    }
  });

  it("la órbita del sol y la luna pasan por la posición del cuerpo dentro del domo", () => {
    for (const sunDirection of [true, false]) {
      const line = track(sunDirection, 360.5, "disc", 1, 9000);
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
    const parts = clipAboveGround([
      [-1, 0, 1],
      [1, 0, -1],
      [2, 0, -1],
      [3, 0, 1],
    ]);
    expect(parts).toHaveLength(2);
    expect(parts[0]?.[parts[0].length - 1]?.[2]).toBe(0);
    expect(parts[1]?.[0]?.[2]).toBe(0);
  });

  it("el domo personal se centra en el observador y mira al cielo local", () => {
    const obs = latLngToScene("disc", RADIUS_FE, 0, 15);
    const rot = earthRotAngle(360.5);
    // El cenit local (x = radio en el globo local) pasado a celeste y a lat/lng.
    const celestial = rotZ([5000, 0, 0], 15 + rot);
    const ll = coordToLatLng(celestial);
    const zenith = personalDomePoint(ll.lat, ll.lng, 0, 15, rot, obs, 5000);
    expect(Math.hypot(zenith[0] - obs[0], zenith[1] - obs[1], zenith[2] - obs[2])).toBeCloseTo(5000, 3);
    expect(zenith[2]).toBeGreaterThan(obs[2] + 4900);
  });

  it("las estrellas de muestra son 73 (6x12 y la polar)", () => {
    const stars = sampleStars();
    expect(stars).toHaveLength(73);
    expect(stars.filter((s) => s.big).length).toBe(19);
    expect(stars.at(-1)).toEqual({ lat: 90, lng: 0, hue: 1, big: true });
  });

  it("los rayos de la Tierra no son vacíos y ShowManyRays cruza más", () => {
    const rot = earthRotAngle(82.5);
    const celest: ModelPoint = [1, 0, 0];
    const one = earthRay(0, 15, celest, rot, "disc", 1, 9000, 5000, 1);
    expect(one.length).toBe(17);
    expect(bezier([0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 0, 0], 4)).toHaveLength(5);
    const few = earthRays(celest, rot, "disc", 1, 9000, 5000, 1, false);
    const many = earthRays(celest, rot, "disc", 1, 9000, 5000, 1, true);
    expect(few.length).toBeGreaterThan(0);
    expect(many.length).toBeGreaterThan(few.length);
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
    const brand = poleMark("disc", 90);
    expect(brand).toHaveLength(2);
    expect(near(brand[0]?.[0]?.[2] ?? 0, 0)).toBe(true);
  });
});

describe("domo personal en el borde del mundo", () => {
  const cases = (["disc", "rect"] as const).flatMap((shape) =>
    [[-78, 20], [-89, 100], [0, 179], [10, 0]].map(([lat, lng]) => ({ shape, lat: lat!, lng: lng! })),
  );
  it.each(cases)("no se sale de $shape en $lat, $lng", ({ shape, lat, lng }) => {
    const obs = latLngToScene(shape, RADIUS_FE, lat, lng);
    const inside = insideWorld(shape, 1, 9000);
    const grid = personalDomeGrid(lat, lng, 30, obs, 3000);
    const clipped = clipInside(grid, inside);
    expect(clipped.length).toBeGreaterThan(0);
    for (const p of clipped.flat()) expect(inside(p)).toBe(true);
    // Lejos del borde no se toca nada.
    if (lat === 10) expect(clipped).toEqual(grid);
    else expect(grid.flat().some((p) => !inside(p))).toBe(lat < 0 || shape === "rect");
  });
});
