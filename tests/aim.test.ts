import { describe, expect, it } from "vitest";
import { groundDrop, groundHeight, intersectGround, pickAim } from "../core/aim";
import { EARTH_RADIUS_M } from "../core/physics";

const norm = (x: number, y: number, z: number) => {
  const m = Math.hypot(x, y, z);
  return { x: x / m, y: y / m, z: z / m };
};

describe("apuntado láser", () => {
  it("el suelo plano está a cero y el curvo cae d²/(2R) cerca", () => {
    expect(groundDrop(0, EARTH_RADIUS_M)).toBe(0);
    expect(groundDrop(100, 1e12)).toBeLessThan(1e-7);
    const d = 1000;
    const exact = EARTH_RADIUS_M - Math.sqrt(EARTH_RADIUS_M ** 2 - d * d);
    expect(groundDrop(d, EARTH_RADIUS_M)).toBeCloseTo(exact, 9);
    expect(groundDrop(d, EARTH_RADIUS_M)).toBeCloseTo((d * d) / (2 * EARTH_RADIUS_M), 3);
    expect(groundHeight(300, 400, EARTH_RADIUS_M)).toBeCloseTo(-groundDrop(500, EARTH_RADIUS_M), 12);
  });

  it("un rayo hacia abajo corta el suelo en el punto que cumple la superficie", () => {
    const origin = { x: 0, y: 5, z: 0 };
    const dir = norm(0, -0.1, -1);
    const hit = intersectGround(origin, dir, EARTH_RADIUS_M, 400_000);
    expect(hit).not.toBeNull();
    const h = hit!;
    expect(h.point.y).toBeCloseTo(groundHeight(h.point.x, h.point.z, EARTH_RADIUS_M), 5);
    expect(h.distance).toBeGreaterThan(45);
    expect(h.distance).toBeLessThan(55);
  });

  it("hacia arriba no toca el suelo; casi rasante llega lejos y se corta en el horizonte", () => {
    expect(intersectGround({ x: 0, y: 5, z: 0 }, norm(0, 0.2, -1), EARTH_RADIUS_M, 400_000)).toBeNull();
    expect(intersectGround({ x: 0, y: 1.7, z: 0 }, norm(0, 0, -1), EARTH_RADIUS_M, 400_000)).toBeNull();
    // Casi rasante: la curvatura lo lleva más lejos que el plano (2 km) pero antes del horizonte.
    const grazing = intersectGround({ x: 0, y: 2, z: 0 }, norm(0, -0.001, -1), EARTH_RADIUS_M, 400_000);
    expect(grazing).not.toBeNull();
    expect(grazing!.distance).toBeGreaterThan(2000);
    expect(grazing!.distance).toBeLessThan(8000);
    expect(grazing!.point.y).toBeCloseTo(groundHeight(grazing!.point.x, grazing!.point.z, EARTH_RADIUS_M), 3);
  });

  it("en suelo plano (radio enorme) el corte es el de un plano", () => {
    const dir = norm(0, -1, -1);
    const hit = intersectGround({ x: 0, y: 10, z: 0 }, dir, 1e12, 400_000);
    expect(hit).not.toBeNull();
    expect(hit!.point.y).toBeCloseTo(0, 6);
    expect(hit!.distance).toBeCloseTo(10 * Math.SQRT2, 5);
  });

  it("el objetivo más cercano gana al suelo; si no hay suelo, el rayo es cielo", () => {
    expect(pickAim({ distance: 900 }, { distance: 120, index: 1 }, 3000)).toEqual({ kind: "target", target: 1, distance: 120, height: 0 });
    expect(pickAim({ distance: 120 }, { distance: 900, index: 0 }, 3000)).toEqual({ kind: "ground", target: null, distance: 120, height: 0 });
    expect(pickAim(null, null, 3000)).toEqual({ kind: "sky", target: null, distance: 3000, height: 0 });
    expect(pickAim({ distance: 80 }, null, 3000).target).toBeNull();
  });
});
