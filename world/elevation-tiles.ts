/**
 * elevation-tiles.ts — elevación detallada bajo demanda: Terrain Tiles (Mapzen,
 * en AWS Open Data). Sin red, el mapa se queda con los datos del repo.
 */

import { TILE_PX, terrarium, type Block } from "../core/tiles";

const URL_BASE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const CACHE_TILES = 120;
const cache = new Map<string, Promise<Float32Array>>();

async function download(key: string): Promise<Float32Array> {
  const response = await fetch(`${URL_BASE}/${key}.png`);
  if (!response.ok) throw new Error(`tesela ${key}: ${response.status}`);
  // Sin conversión de color: los canales son números, no colores.
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const canvas = new OffscreenCanvas(TILE_PX, TILE_PX);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  const data = ctx.getImageData(0, 0, TILE_PX, TILE_PX).data;
  return Float32Array.from({ length: TILE_PX * TILE_PX }, (_, i) => terrarium(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!));
}

function fetchTile(key: string): Promise<Float32Array> {
  let tile = cache.get(key);
  if (!tile) {
    tile = download(key);
    cache.set(key, tile);
    tile.catch(() => cache.delete(key));
    if (cache.size > CACHE_TILES) cache.delete(cache.keys().next().value!);
  }
  return tile;
}

/** Un bloque de teselas cosido en una sola rejilla. */
export async function fetchBlock({ x, y, z, side }: Block): Promise<Float32Array> {
  const width = side * TILE_PX;
  const out = new Float32Array(width * width);
  await Promise.all(
    Array.from({ length: side * side }, async (_, i) => {
      const [cx, cy] = [i % side, Math.floor(i / side)];
      const tile = await fetchTile(`${z}/${x + cx}/${y + cy}`);
      for (let row = 0; row < TILE_PX; row += 1) {
        out.set(tile.subarray(row * TILE_PX, (row + 1) * TILE_PX), (cy * TILE_PX + row) * width + cx * TILE_PX);
      }
    }),
  );
  return out;
}
