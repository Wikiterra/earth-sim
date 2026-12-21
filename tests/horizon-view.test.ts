import { describe, expect, it } from "vitest";
import {
  DEFAULT_VISIBILITY_M,
  focalFromVerticalFov,
  opticalHorizon,
  visibilityAt,
  REFRACTIONS,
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

  it("la focal equivalente (mm) es la inversa del campo vertical", () => {
    for (const focal of [20, 28, 50, 200, 800]) {
      expect(focalFromVerticalFov(verticalFov(focal, 1.6), 1.6)).toBeCloseTo(focal, 6);
    }
  });

  it("el horizonte óptico es el geométrico si el aire deja verlo; si no, manda la visibilidad", () => {
    // A 1,7 m de ojo el horizonte está a ~5 km: con 100 km de visibilidad manda la geometría.
    const low = viewData(1.7, 0.13);
    const clear = opticalHorizon(low, DEFAULT_VISIBILITY_M);
    expect(clear.limitedBy).toBe("geometry");
    expect(clear.distance).toBe(low.distance);
    expect(clear.dip).toBe(low.refractedDip);
    // A 100 km de altura el geométrico pasa de 1.100 km: con 80 km de visibilidad se corta antes.
    const high = viewData(100_000, 0.13);
    const hazy = opticalHorizon(high, 80_000);
    expect(hazy.limitedBy).toBe("visibility");
    expect(hazy.distance).toBe(80_000);
    expect(hazy.dip).toBeCloseTo(Math.atan2(100_000, 80_000), 9);
    expect(hazy.dip).toBeGreaterThan(low.refractedDip);
    // En un mundo plano el borde está a decenas de miles de km: siempre manda la visibilidad.
    const flatEdge = { ...low, distance: 20_015_000, refractedDip: 0 };
    expect(opticalHorizon(flatEdge, 100_606).limitedBy).toBe("visibility");
  });
});

describe("visibilidad con la altura", () => {
  it("a ras de suelo es la del medio y crece al subir, con tope", () => {
    expect(visibilityAt(100_000, 0)).toBe(100_000);
    expect(visibilityAt(100_000, 12_000)).toBeGreaterThan(1_000_000);
    expect(visibilityAt(100_000, 400_000)).toBe(20_000_000);
  });
});

describe("refracción extrema", () => {
  it("sobre agua fría asoma lo oculto y sobre suelo caliente se esconde más", () => {
    const hidden = (k: number) => targetData(30_000, 100, viewData(2, k)).objHidden;
    expect(REFRACTIONS).toContain("0.5");
    expect(REFRACTIONS).toContain("-0.2");
    expect(hidden(0.5)).toBeLessThan(hidden(0.13));
    expect(hidden(-0.2)).toBeGreaterThan(hidden(0.13));
    expect(Number.isFinite(viewData(2, -0.2).refractedDip)).toBe(true);
  });
});
