/**
 * map-paint.ts — el mapa equirectangular pintado desde la elevación: tierra por
 * altura, mar por profundidad y sombra de ladera. Es la misma textura para el
 * globo, el disco y el rectángulo, así que las tres comparten costas y sierras.
 */

import type { Terrain } from "./terrain";

type Rgb = readonly [number, number, number];

const LAND: ReadonlyArray<readonly [number, Rgb]> = [
  [0, [132, 178, 102]],
  [400, [152, 186, 108]],
  [1200, [186, 172, 114]],
  [2500, [160, 128, 96]],
  [4200, [150, 134, 124]],
  [5500, [236, 238, 240]],
];
const SEA: ReadonlyArray<readonly [number, Rgb]> = [
  [0, [104, 156, 200]],
  [200, [72, 122, 178]],
  [4000, [62, 108, 166]],
  [7000, [44, 82, 138]],
];
const ICE: Rgb = [232, 238, 242];

function ramp(stops: ReadonlyArray<readonly [number, Rgb]>, at: number): Rgb {
  let previous = stops[0]!;
  for (const stop of stops) {
    if (at <= stop[0]) {
      const t = stop === previous ? 0 : (at - previous[0]) / (stop[0] - previous[0]);
      return [0, 1, 2].map((c) => previous[1][c]! + (stop[1][c]! - previous[1][c]!) * t) as unknown as Rgb;
    }
    previous = stop;
  }
  return previous[1];
}

/** RGBA de `width`×`width/2`, con el norte arriba y −180° a la izquierda. */
export function paintMap(terrain: Terrain, width: number): Uint8ClampedArray<ArrayBuffer> {
  const height = width / 2;
  const out = new Uint8ClampedArray(width * height * 4);
  const step = 360 / width;
  let north = new Float32Array(width);
  let row = new Float32Array(width);
  const fill = (target: Float32Array, y: number) => {
    const lat = 90 - (y + 0.5) * step;
    for (let x = 0; x < width; x += 1) target[x] = terrain.elevationAt(lat, -180 + (x + 0.5) * step);
  };
  fill(north, 0);
  for (let y = 0; y < height; y += 1) {
    fill(row, y);
    const lat = 90 - (y + 0.5) * step;
    for (let x = 0; x < width; x += 1) {
      const h = row[x]!;
      const land = h > 0;
      // Hielo: la Antártida entera y lo alto del Ártico.
      const ice = land && (lat < -62 || (lat > 62 && h > 1300));
      const color = ice ? ICE : land ? ramp(LAND, h) : ramp(SEA, -h);
      // Luz desde el noroeste; solo en tierra, el mar es liso.
      const slope = land ? (h - row[(x + width - 1) % width]! + (h - north[x]!)) / 1200 : 0;
      const shade = 1 + Math.min(Math.max(slope, -0.3), 0.3);
      const i = (y * width + x) * 4;
      out[i] = color[0] * shade;
      out[i + 1] = color[1] * shade;
      out[i + 2] = color[2] * shade;
      out[i + 3] = 255;
    }
    [north, row] = [row, north];
  }
  return out;
}
