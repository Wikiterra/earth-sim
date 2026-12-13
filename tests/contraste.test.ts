// Contraste WCAG AA de la paleta, en claro y en oscuro.
//
// No se comprueba a ojo: cada par texto/fondo que usa la interfaz pasa por aquí.
// Cuerpo de texto exige 4,5:1; los pares que solo se usan como adorno no entran.

import { describe, expect, it } from "vitest";
import { CLARO, OSCURO, contraste, type Paleta } from "../ui/tokens";

/** Pares que la interfaz usa de verdad, con el mínimo que les toca. */
function pares(p: Paleta): Array<[string, string, string, number]> {
  return [
    ["texto sobre fondo", p.texto, p.fondo, 4.5],
    ["texto sobre superficie", p.texto, p.superficie, 4.5],
    ["texto sobre superficie alta", p.texto, p.superficieAlta, 4.5],
    ["texto suave sobre fondo", p.textoSuave, p.fondo, 4.5],
    ["texto suave sobre superficie", p.textoSuave, p.superficie, 4.5],
    ["texto de marca sobre marca (botón)", p.marcaTexto, p.marca, 4.5],
    ["texto sobre marca suave (chip activo)", p.texto, p.marcaSuave, 4.5],
    ["marca como texto sobre fondo (foco)", p.marca, p.fondo, 3],
    // El borde no entra en 1.4.11: los controles se identifican por su texto, no
    // por el contorno, así que es decorativo. Se deja fuera a propósito.
  ];
}

describe.each([
  ["claro", CLARO],
  ["oscuro", OSCURO],
])("contraste %s", (_nombre, paleta) => {
  for (const [que, a, b, minimo] of pares(paleta)) {
    it(`${que} ≥ ${minimo}:1`, () => {
      const razon = contraste(a, b);
      expect(razon, `${que}: ${razon.toFixed(2)}:1`).toBeGreaterThanOrEqual(minimo);
    });
  }
});

describe("luminancia y contraste", () => {
  it("blanco sobre negro es 21:1", () => {
    expect(contraste("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });

  it("el mismo color es 1:1", () => {
    expect(contraste("#336699", "#336699")).toBeCloseTo(1, 10);
  });

  it("acepta hex corto", () => {
    expect(contraste("#fff", "#000")).toBeCloseTo(21, 5);
  });
});
