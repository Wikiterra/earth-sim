import { describe, expect, it } from "vitest";
import {
  refractionCoefficient,
  targetData,
  viewData,
  frameTarget,
  verticalFov,
  surfacePoint,
} from "../core/horizon-view";

describe("vista del horizonte", () => {
  it("a 100 m ve el horizonte a 35,7 km sin refracción y a 39 km con k = 0,17", () => {
    expect(viewData(100, 0).distance / 1000).toBeCloseTo(35.7, 1);
    expect(viewData(100, 0.17).distance / 1000).toBeCloseTo(39.2, 0);
  });

  it("toma k de la presión y temperatura o de un valor fijo", () => {
    expect(refractionCoefficient("pt", 1013.25, 288.15)).toBeCloseTo(0.171, 3);
    expect(refractionCoefficient("0", 1013.25, 288.15)).toBe(0);
    expect(refractionCoefficient("0.13", 500, 250)).toBe(0.13);
  });

  it("el punto del horizonte cae bajo el ojo con el ángulo de caída", () => {
    const view = viewData(100, 0.17);
    const p = surfacePoint(view.distance, view.radius);
    expect(Math.atan2(view.height + p.drop, p.ahead)).toBeCloseTo(view.refractedDip, 9);
  });

  it("no oculta nada antes del horizonte y oculta la base después", () => {
    const view = viewData(2, 0);
    expect(targetData(3000, 10, view).objHidden).toBe(0);
    // 12 km desde 2 m: unos 4 m ocultos, medidos desde el horizonte a 5 km.
    expect(targetData(12000, 10, view).objHidden).toBeCloseTo(3.79, 1);
    expect(targetData(60000, 10, view).objHidden).toBe(10);
  });

  it("la focal larga estrecha el campo y el encuadre apunta al objetivo", () => {
    expect(verticalFov(50, 1.5)).toBeCloseTo(27, 0);
    expect(verticalFov(3000, 1.5)).toBeLessThan(0.5);
    const far = frameTarget(12000, 10, viewData(2, 0), 1.5);
    expect(far.focal).toBeGreaterThan(300);
    expect(Math.abs(far.pitchAngle)).toBeLessThan(0.2);
  });
});
