import { describe, expect, it } from "vitest";
import { effectiveZoom, FIT_ASPECT, MAP_SCALE, orbitalView } from "../world/space";

describe("escala del mapa orbital", () => {
  it("el mapa se dibuja algo más pequeño (92 %) y cabe entero a lo ancho", () => {
    expect(MAP_SCALE).toBeLessThan(1);
    expect(effectiveZoom(1.4, FIT_ASPECT * 2)).toBeCloseTo(1.4 * MAP_SCALE, 9);
    expect(effectiveZoom(1.4, FIT_ASPECT / 2)).toBeCloseTo(1.4 * MAP_SCALE * 0.5, 9);
    const view = orbitalView(20015, 1.4 * MAP_SCALE);
    expect(view.scale).toBe(1);
    expect(view.fov).toBeGreaterThan(30);
  });

  it("con zoom grande acerca la cámara cuando el campo llega al mínimo", () => {
    const view = orbitalView(50_000, 100 * MAP_SCALE);
    expect(view.fov).toBe(1);
    expect(view.scale).toBeLessThan(1);
    expect(view.scale).toBeGreaterThan(0);
  });
});
