import { describe, expect, it } from "vitest";
import { terrarium, tileBlock, tileLat, tileLng, tileX, tileY, zoomFor } from "../core/tiles";
import { latLngToScene } from "../core/world-geometry";
import { dialLng, noonLng, utcHours } from "../core/dates";
import { paintPatch } from "../core/map-paint";
import { walkSpeed } from "../core/walker";

describe("teselas", () => {
  it("ida y vuelta, con Tenerife en su sitio", () => {
    const [x, y] = [tileX(-16.6, 11), tileY(28.3, 11)];
    expect([Math.floor(x), Math.floor(y)]).toEqual([929, 856]);
    expect(tileLng(x, 11)).toBeCloseTo(-16.6, 9);
    expect(tileLat(y, 11)).toBeCloseTo(28.3, 9);
  });

  it("elige zoom por el tamaño del píxel y no se sale del mundo", () => {
    expect(zoomFor(0.07, 28)).toBe(11);
    expect(zoomFor(1000, 0)).toBe(3);
    expect(tileBlock(0, 179.9, 5, 5)).toEqual({ x: 27, y: 14, z: 5, side: 5 });
  });

  it("decodifica la elevación", () => {
    expect(terrarium(128, 0, 0)).toBe(0);
    expect(terrarium(142, 126, 0)).toBe(3710);
  });
});

describe("parche de cerca", () => {
  const paint = (tint: number[]) =>
    paintPatch({
      metresPerPixel: Float32Array.of(100),
      elevation: Float32Array.of(500),
      tint: Uint8ClampedArray.from(tint),
      width: 1,
      height: 1,
      style: "real",
    });

  it("no se deja teñir por un píxel de mar mezclado en una isla", () => {
    expect(paint([175, 205, 210, 255])).toEqual(paint([100, 160, 200, 255]));
    expect(paint([200, 180, 120, 255])).not.toEqual(paint([100, 160, 200, 255]));
  });
});

describe("velocidad a pie", () => {
  it("crece con la altura y con el turbo", () => {
    expect(walkSpeed(1.7, false)).toBe(6);
    expect(walkSpeed(1000, false)).toBeGreaterThan(400);
    expect(walkSpeed(1.7, true)).toBe(18);
  });
});

describe("esfera horaria", () => {
  it("pone el 12 en Greenwich y el 0 en el antimeridiano; crece hacia el oeste", () => {
    expect(dialLng(12)).toBe(0);
    expect(dialLng(13)).toBe(-15);
    expect(dialLng(11)).toBe(15);
    expect(dialLng(0)).toBe(-180);
    expect(dialLng(23)).toBe(-165);
    for (let hour = 0; hour < 24; hour += 1) expect(dialLng(hour)).toBe(noonLng(hour));
    expect(noonLng(12)).toBe(0);
    expect(noonLng(0)).toBe(-180);
  });

  it("en el disco los números crecen en sentido horario visto desde arriba", () => {
    // Visto desde arriba (x a la derecha, y arriba), el ángulo de cada meridiano
    // debe bajar al subir la hora: eso es el sentido de las agujas.
    const angle = (hour: number) => {
      const [x, y] = latLngToScene("disc", 20015, 30, dialLng(hour));
      return Math.atan2(y, x);
    };
    for (let hour = 1; hour < 12; hour += 1) {
      let step = angle(hour) - angle(hour - 1);
      if (step > Math.PI) step -= 2 * Math.PI;
      if (step < -Math.PI) step += 2 * Math.PI;
      expect(step).toBeLessThan(0);
    }
  });

  it("a las 00:00 UTC es mediodía en el antimeridiano", () => {
    expect(utcHours(360)).toBe(0);
    expect(utcHours(360.5)).toBe(12);
  });
});
