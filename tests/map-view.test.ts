import { describe, expect, it } from "vitest";
import { MAX_MAP_SCALE, clampMap, mapPoint, panMap, zoomMap } from "../core/map-view";

const whole = { scale: 1, x: 0.5, y: 0.5 };

describe.each([
  ["móvil", 396, 850],
  ["apaisado", 900, 350],
  ["tableta", 804, 1100],
  ["escritorio", 1264, 730],
])("mapa entero en %s", (_, w, h) => {
  it("abre entero y centrado", () => {
    expect(clampMap({ scale: 0.2, x: 0, y: 1 }, w, h)).toEqual(whole);
  });

  it("al pellizcar no se mueve lo que hay bajo los dedos", () => {
    let view = zoomMap(whole, w, h, 6, w / 2, h / 2);
    const px = w * 0.6;
    const py = h * 0.45;
    const before = mapPoint(view, w, h, px, py);
    view = zoomMap(view, w, h, 1.3, px, py);
    const after = mapPoint(view, w, h, px, py);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it("no pasa del borde ni de los límites de ampliación", () => {
    const big = zoomMap(whole, w, h, 999, w / 2, h / 2);
    expect(big.scale).toBe(MAX_MAP_SCALE);
    const corner = mapPoint(panMap(big, w, h, 1e6, 1e6), w, h, 0, 0);
    expect(corner.x).toBeCloseTo(0, 9);
    expect(corner.y).toBeCloseTo(0, 9);
    expect(zoomMap(big, w, h, 0.001, 0, 0)).toEqual(whole);
  });
});
