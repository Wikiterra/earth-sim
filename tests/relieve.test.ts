import { describe, expect, it } from "vitest";
import { alcanceRelieve, amplitudRelieve, formaRelieve } from "../core/relieve";
import { datosVista, puntoSuperficie } from "../core/vista-horizonte";

describe("relieve cercano", () => {
  it("nunca tapa el horizonte, a ninguna altura", () => {
    for (const altura of [1.7, 10, 100, 500]) {
      const v = datosVista(altura, 0.17);
      for (let d = 1; d < v.distancia; d *= 1.1) {
        const p = puntoSuperficie(d, v.radio);
        const cima = -p.caida + amplitudRelieve(d, altura, v.distancia, v.radio);
        // Elevación de la cima vista desde el ojo, siempre bajo la del horizonte.
        expect(Math.atan2(cima - altura, p.avance), `h=${altura} d=${d}`).toBeLessThan(-v.dipRefractado);
      }
    }
  });

  it("es llano a los pies y se acaba antes del horizonte", () => {
    const v = datosVista(2, 0.17);
    expect(amplitudRelieve(0, 2, v.distancia, v.radio)).toBe(0);
    expect(amplitudRelieve(100, 2, v.distancia, v.radio)).toBeGreaterThan(0.5);
    expect(alcanceRelieve(v.distancia)).toBeLessThan(v.distancia);
    expect(amplitudRelieve(alcanceRelieve(v.distancia), 2, v.distancia, v.radio)).toBe(0);
  });

  it("la forma se mantiene en [−1, 1] y pierde el detalle fino de lejos", () => {
    for (let i = 0; i < 500; i += 1) expect(Math.abs(formaRelieve(i * 7.3, i * -3.1, 50).alto)).toBeLessThanOrEqual(1);
    expect(formaRelieve(5, 5, 100_000)).toEqual({ alto: 0, dx: 0, dz: 0 });
  });
});
