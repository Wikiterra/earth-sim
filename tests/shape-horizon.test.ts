import { describe, expect, it } from "vitest";
import { targetData } from "../core/horizon-view";
import { edgeDistance, shapeView } from "../core/shape-horizon";

const KM = 1000;

describe("horizonte por geometría", () => {
  it("disco: desde el polo, el borde está a un radio en cualquier rumbo", () => {
    for (const heading of [0, 90, 213]) expect(edgeDistance("disc", 90, 0, heading) / KM).toBeCloseTo(20015, 0);
  });

  it("disco: en el ecuador, mirando al polo se cruza todo y de espaldas solo la mitad", () => {
    expect(edgeDistance("disc", 0, 40, 0) / KM).toBeCloseTo(30022.5, 0);
    expect(edgeDistance("disc", 0, 40, 180) / KM).toBeCloseTo(10007.5, 0);
  });

  it("rectángulo: el borde depende del rumbo", () => {
    expect(edgeDistance("rect", 0, 0, 0) / KM).toBeCloseTo(10007.5, 0);
    expect(edgeDistance("rect", 0, 0, 90) / KM).toBeCloseTo(20015, 0);
    expect(edgeDistance("rect", 0, 0, 270) / KM).toBeCloseTo(20015, 0);
  });

  it("en plano nada queda oculto; en la esfera sí", () => {
    const at = { lat: 0, lng: 0, heading: 0 };
    const flat = shapeView({ ...at, shape: "disc" }, 1.7, 0.13);
    const globe = shapeView({ ...at, shape: "sphere" }, 1.7, 0.13);
    expect(targetData(30 * KM, 20, flat).objHidden).toBe(0);
    expect(targetData(30 * KM, 20, globe).objHidden).toBeGreaterThan(0);
    expect(flat.distance).toBeGreaterThan(globe.distance);
    expect(flat.refractedDip).toBeLessThan(1e-6);
  });
});
