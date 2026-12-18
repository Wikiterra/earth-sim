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

export const MAP_STYLES = ["real", "carto"] as const;
export type MapStyle = (typeof MAP_STYLES)[number];

const CARTO_LAND: Rgb = [236, 231, 217];
const CARTO_SEA: Rgb = [158, 196, 232];
const CARTO_ICE: Rgb = [250, 250, 250];
const CARTO_COAST: Rgb = [112, 146, 178];

/** Cartografía: tierra, agua, hielo y la línea de costa, sin relieve. */
export function paintCarto(terrain: Terrain, width: number): Uint8ClampedArray<ArrayBuffer> {
  const height = width / 2;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const land = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const lat = 90 - ((y + 0.5) * 180) / height;
    for (let x = 0; x < width; x += 1) {
      land[y * width + x] = terrain.isLand(lat, ((x + 0.5) * 360) / width - 180) ? 1 : 0;
    }
  }
  for (let y = 0; y < height; y += 1) {
    const lat = 90 - ((y + 0.5) * 180) / height;
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      let color = CARTO_SEA;
      if (land[i]) {
        const shore =
          !land[y * width + ((x + 1) % width)] ||
          !land[y * width + ((x + width - 1) % width)] ||
          land[Math.max(i - width, x)] === 0 ||
          land[Math.min(i + width, (height - 1) * width + x)] === 0;
        const frozen = lat < -60 || (lat > 60 && terrain.elevationAt(lat, ((x + 0.5) * 360) / width - 180) > 1400);
        color = shore ? CARTO_COAST : frozen ? CARTO_ICE : CARTO_LAND;
      }
      pixels.set([color[0], color[1], color[2], 255], i * 4);
    }
  }
  return pixels;
}

export interface PatchInput {
  /** Metros por píxel, fila a fila: en Mercator cambia con la latitud. */
  metresPerPixel: Float32Array;
  elevation: Float32Array;
  /** Color regional (RGBA) del mapa del mundo, del mismo tamaño. */
  tint: Uint8ClampedArray;
  width: number;
  height: number;
  style: MapStyle;
}

/** Un trozo de mapa de cerca: color por altura y región, y sombra de ladera. */
export function paintPatch({ metresPerPixel, elevation, tint, width, height, style }: PatchInput): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const at = (x: number, y: number) =>
    Math.max(elevation[Math.min(Math.max(y, 0), height - 1) * width + Math.min(Math.max(x, 0), width - 1)]!, 0);
  for (let y = 0; y < height; y += 1) {
    const step = metresPerPixel[y]! * 2;
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const metres = elevation[i]!;
      let color: Rgb;
      if (metres <= 0) {
        color = style === "carto" ? CARTO_SEA : ramp(SEA, -metres);
      } else {
        // Luz desde el noroeste; las pendientes se exageran para que se lean.
        const slope = (at(x + 1, y) - at(x - 1, y) + at(x, y + 1) - at(x, y - 1)) / step;
        const shade = Math.min(Math.max(1 + slope * (style === "carto" ? 0.5 : 1.1), 0.55), 1.4);
        let base: Rgb = CARTO_LAND;
        if (style === "real") {
          const byHeight = ramp(LAND, metres);
          const [r, g, b] = [tint[i * 4]!, tint[i * 4 + 1]!, tint[i * 4 + 2]!];
          // Una isla o una orilla ocupan pocos píxeles del mapa del mundo y salen
          // mezcladas con el mar: solo vale el color claramente de tierra, o el hielo.
          const ice = Math.min(r, g, b) > 215;
          const weight = ice ? 0.5 : Math.min(Math.max((g - b - 4) / 24, 0), 1) / 2;
          base = [
            byHeight[0] + (r - byHeight[0]) * weight,
            byHeight[1] + (g - byHeight[1]) * weight,
            byHeight[2] + (b - byHeight[2]) * weight,
          ];
        }
        color = [base[0] * shade, base[1] * shade, base[2] * shade];
      }
      pixels[i * 4] = color[0];
      pixels[i * 4 + 1] = color[1];
      pixels[i * 4 + 2] = color[2];
      pixels[i * 4 + 3] = 255;
    }
  }
  return pixels;
}
