import { describe, expect, it } from "vitest";
import { reliefReach, reliefAmplitude, reliefShape } from "../core/relief";
import { viewData, surfacePoint } from "../core/horizon-view";

describe("relieve cercano", () => {
  it("nunca tapa el horizonte, a ninguna altura", () => {
    for (const height of [1.7, 10, 100, 500]) {
      const v = viewData(height, 0.17);
      for (let d = 1; d < v.distance; d *= 1.1) {
        const p = surfacePoint(d, v.radius);
        const peak = -p.drop + reliefAmplitude(d, height, v.distance, v.radius);
        // Elevación de la cima vista desde el ojo, siempre bajo la del horizonte.
        expect(Math.atan2(peak - height, p.ahead), `h=${height} d=${d}`).toBeLessThan(-v.refractedDip);
      }
    }
  });

  it("es llano a los pies y se acaba antes del horizonte", () => {
    const v = viewData(2, 0.17);
    expect(reliefAmplitude(0, 2, v.distance, v.radius)).toBe(0);
    expect(reliefAmplitude(100, 2, v.distance, v.radius)).toBeGreaterThan(0.5);
    expect(reliefReach(v.distance)).toBeLessThan(v.distance);
    expect(reliefAmplitude(reliefReach(v.distance), 2, v.distance, v.radius)).toBe(0);
  });

  it("la forma se mantiene en [−1, 1] y pierde el detalle fino de lejos", () => {
    for (let i = 0; i < 500; i += 1) expect(Math.abs(reliefShape(i * 7.3, i * -3.1, 50).high)).toBeLessThanOrEqual(1);
    expect(reliefShape(5, 5, 100_000)).toEqual({ high: 0, dx: 0, dz: 0 });
  });
});
