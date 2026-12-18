import { describe, expect, it } from "vitest";
import { earthRotAngle, RADIUS_FE } from "../core/astro";
import { eclipticBand, eclipticToEquatorial, eclipticToSim, scenePos, toSimCelest } from "../core/chart-sky";

const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

describe("cielo de la carta", () => {
  it("el punto 0° de Aries pasa al equinoccio del modelo", () => {
    const eq = eclipticToEquatorial(0, 0, 23.44);
    expect(eq.ra).toBeCloseTo(0, 9);
    expect(eq.dec).toBeCloseTo(0, 9);
    expect(toSimCelest(0, 0)).toEqual({ lat: 0, lng: 0 });
    expect(toSimCelest(350, 10)).toEqual({ lat: 10, lng: -10 });
  });

  it("un punto eclíptico a 90° tiene la declinación de la oblicuidad", () => {
    const eq = eclipticToEquatorial(90, 0, 23.44);
    expect(eq.ra).toBeCloseTo(90, 9);
    expect(eq.dec).toBeCloseTo(23.44, 9);
    const sim = eclipticToSim(90, 0, 23.44);
    expect(sim.lat).toBeCloseTo(23.44, 9);
    expect(sim.lng).toBeCloseTo(90, 9);
  });

  it("la banda del zodiaco recorre 360° y el borde ±8° se separa de la eclíptica", () => {
    const middle = eclipticBand(23.44, 0, 360);
    const border = eclipticBand(23.44, 8, 360);
    expect(middle).toHaveLength(360);
    expect(border).toHaveLength(360);
    expect(middle[0]).toEqual(eclipticToSim(0, 0, 23.44));
    expect(middle[90]?.lat).toBeCloseTo(23.44, 6);
    expect(border[90]!.lat).toBeGreaterThan(middle[90]!.lat);
  });

  it("coloca un punto celeste sobre el domo en el disco y en órbita en la esfera", () => {
    const rot = earthRotAngle(82.5);
    const p = scenePos("disc", { lat: 0, lng: 15 }, 1, 9000, rot);
    expect(near(Math.hypot(p[0], p[1]), RADIUS_FE / 2, 1e-3)).toBe(true);
    expect(near(p[2], 9000 * Math.sqrt(3) / 2, 1e-3)).toBe(true);
    // El domo es elipsoide: r²/R² + z²/H² = 1.
    expect(Math.hypot(p[0], p[1]) ** 2 / RADIUS_FE ** 2 + p[2] ** 2 / 9000 ** 2).toBeCloseTo(1, 9);
    const sphere = scenePos("sphere", { lat: 0, lng: 15 }, 1, 9000, rot);
    expect(Math.hypot(sphere[0], sphere[1], sphere[2])).toBeCloseTo(RADIUS_FE + 9000, 3);
  });
});
