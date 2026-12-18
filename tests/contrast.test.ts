// Contraste WCAG AA de la paleta, en claro y en oscuro.
//
// No se comprueba a ojo: cada par texto/fondo que usa la interfaz pasa por aquí.
// Cuerpo de texto exige 4,5:1; los pares que solo se usan como adorno no entran.

import { describe, expect, it } from "vitest";
import { LIGHT, DARK, contrast, type Palette } from "../ui/tokens";

/** Pares que la interfaz usa de verdad, con el mínimo que les toca. */
function pairs(p: Palette): Array<[string, string, string, number]> {
  return [
    ["texto sobre fondo", p.text, p.background, 4.5],
    ["texto sobre superficie", p.text, p.surface, 4.5],
    ["texto sobre superficie alta", p.text, p.surfaceHigh, 4.5],
    ["texto suave sobre fondo", p.textMuted, p.background, 4.5],
    ["texto suave sobre superficie", p.textMuted, p.surface, 4.5],
    ["texto de marca sobre marca (botón)", p.brandText, p.brand, 4.5],
    ["texto sobre marca suave (chip activo)", p.text, p.brandSoft, 4.5],
    ["marca como texto sobre fondo (foco)", p.brand, p.background, 3],
    // El borde no entra en 1.4.11: los controles se identifican por su texto, no
    // por el contorno, así que es decorativo. Se deja fuera a propósito.
  ];
}

describe.each([
  ["light", LIGHT],
  ["dark", DARK],
])("contraste %s", (_name, palette) => {
  for (const [what, a, b, minimum] of pairs(palette)) {
    it(`${what} ≥ ${minimum}:1`, () => {
      const ratio = contrast(a, b);
      expect(ratio, `${what}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(minimum);
    });
  }
});

describe("luminancia y contraste", () => {
  it("blanco sobre negro es 21:1", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  });

  it("el mismo color es 1:1", () => {
    expect(contrast("#336699", "#336699")).toBeCloseTo(1, 10);
  });

  it("acepta hex corto", () => {
    expect(contrast("#fff", "#000")).toBeCloseTo(21, 5);
  });
});
