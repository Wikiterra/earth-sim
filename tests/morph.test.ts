import { describe, expect, it } from "vitest";
import { blendPositions, easeInOut } from "../world/morph";
import { buildGeometry } from "../world/surface";

const RADIUS = 20015;

function positions(shape: "sphere" | "disc" | "rect"): Float32Array {
  return buildGeometry(shape, RADIUS).getAttribute("position").array as Float32Array;
}

describe("transición entre geometrías", () => {
  it("el suavizado respeta los extremos y es monótono", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(-3)).toBe(0);
    expect(easeInOut(7)).toBe(1);
    let previous = 0;
    for (let i = 1; i <= 20; i += 1) {
      const v = easeInOut(i / 20);
      expect(v).toBeGreaterThanOrEqual(previous);
      previous = v;
    }
  });

  for (const [a, b] of [
    ["sphere", "disc"],
    ["disc", "rect"],
    ["rect", "sphere"],
  ] as const) {
    it(`${a} → ${b}: los extremos son exactamente cada forma y no hay NaN`, () => {
      const from = positions(a);
      const to = positions(b);
      const out = new Float32Array(from.length);

      blendPositions(from, to, 0, out);
      expect(Array.from(out)).toEqual(Array.from(from));
      blendPositions(from, to, 1, out);
      expect(Array.from(out)).toEqual(Array.from(to));

      blendPositions(from, to, 0.5, out);
      for (let i = 0; i < out.length; i += 1) {
        expect(Number.isFinite(out[i]!)).toBe(true);
        // El punto medio queda entre los dos.
        const lo = Math.min(from[i]!, to[i]!) - 1e-3;
        const hi = Math.max(from[i]!, to[i]!) + 1e-3;
        expect(out[i]!).toBeGreaterThanOrEqual(lo);
        expect(out[i]!).toBeLessThanOrEqual(hi);
      }
    });
  }

  it("rechaza rejillas de distinto tamaño", () => {
    expect(() => blendPositions(new Float32Array(3), new Float32Array(6), 0.5, new Float32Array(3))).toThrow();
  });
});
