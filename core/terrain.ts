/**
 * terrain.ts — la elevación real de la Tierra, muestreada por latitud y
 * longitud. Vale igual para el globo, el disco y el rectángulo: cada uno solo
 * cambia dónde pone ese punto. El formato está en `public/terrain/README.md`.
 */

export interface Terrain {
  width: number;
  height: number;
  /** Metros sobre el nivel del mar; negativo en el agua. */
  elevationAt(lat: number, lng: number): number;
  isLand(lat: number, lng: number): boolean;
  /** Una fuente más fina donde la haya; devuelve `undefined` fuera de ella. */
  setFine(source: ((lat: number, lng: number) => number | undefined) | null): void;
  /** Suma un mosaico de detalle, ya descomprimido. */
  addTile(name: string, bytes: Uint8Array): void;
}

/** Rejilla de detalle: 9 km por celda, en mosaicos de 120×120 (10°). */
export const DETAIL_WIDTH = 4320;
export const DETAIL_TILE = 120;

/** Columnas y filas de los mosaicos que tocan un cuadro de ±`reach`° de latitud. */
export function tilesAround(lat: number, lng: number, reach: number): string[] {
  const span = 360 / (DETAIL_WIDTH / DETAIL_TILE);
  const across = reach / Math.max(Math.cos((lat * Math.PI) / 180), 0.2);
  const names = new Set<string>();
  const rows = 180 / span;
  const columns = 360 / span;
  for (let y = lat + reach; ; y -= span) {
    const ty = Math.min(Math.max(Math.floor((90 - Math.max(y, lat - reach)) / span), 0), rows - 1);
    for (let x = lng - across; ; x += span) {
      const tx = Math.floor((Math.min(x, lng + across) + 180) / span);
      names.add(`${((tx % columns) + columns) % columns}_${ty}`);
      if (x >= lng + across) break;
    }
    if (y <= lat - reach) break;
  }
  return [...names];
}

/** Códigos de una rejilla guardada: ancho, alto, cota máxima y diferencias. */
function decode(bytes: Uint8Array): { width: number; height: number; maxM: number; codes: Int8Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint16(0, true);
  const height = view.getUint16(2, true);
  const maxM = view.getUint16(4, true);
  if (bytes.byteLength !== 8 + width * height) throw new Error("terreno: tamaño inesperado");
  const codes = new Int8Array(width * height);
  for (let i = 0; i < codes.length; i += 1) {
    codes[i] = bytes[8 + i]! + (i % width === 0 ? 0 : codes[i - 1]!);
  }
  return { width, height, maxM, codes };
}

/** Interpreta los bytes ya descomprimidos. */
export function parseTerrain(bytes: Uint8Array): Terrain {
  const { width, height, maxM, codes } = decode(bytes);
  const metres = Float32Array.from({ length: 256 }, (_, i) => {
    const c = i - 128;
    return Math.sign(c) * (c / 127) ** 2 * maxM;
  });
  const tiles = new Map<number, Int8Array>();
  const tilesAcross = DETAIL_WIDTH / DETAIL_TILE;
  const detailHeight = DETAIL_WIDTH / 2;

  /** Interpolación bilineal entre centros de celda; el meridiano 180 se cierra. */
  const sample = (
    lat: number,
    lng: number,
    across: number,
    down: number,
    at: (x: number, y: number) => number,
  ): number => {
    const x = ((((lng + 180) / 360) * across - 0.5) % across + across) % across;
    const y = Math.min(Math.max(((90 - lat) / 180) * down - 0.5, 0), down - 1);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = (x0 + 1) % across;
    const y1 = Math.min(y0 + 1, down - 1);
    const north = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * (x - x0);
    const south = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * (x - x0);
    return north + (south - north) * (y - y0);
  };

  const coarse = (lat: number, lng: number) => sample(lat, lng, width, height, (x, y) => metres[codes[y * width + x]! + 128]!);

  let fine: ((lat: number, lng: number) => number | undefined) | null = null;

  const elevationAt = (lat: number, lng: number): number => {
    const near = fine?.(lat, lng);
    if (near !== undefined) return near;
    if (tiles.size === 0) return coarse(lat, lng);
    let found = false;
    const value = sample(lat, lng, DETAIL_WIDTH, detailHeight, (x, y) => {
      const tile = tiles.get(Math.floor(y / DETAIL_TILE) * tilesAcross + Math.floor(x / DETAIL_TILE));
      // Sin mosaico vale la rejilla general en ese mismo punto: no deja escalón.
      if (!tile) return coarse(90 - ((y + 0.5) * 180) / detailHeight, ((x + 0.5) * 360) / DETAIL_WIDTH - 180);
      found = true;
      return metres[tile[(y % DETAIL_TILE) * DETAIL_TILE + (x % DETAIL_TILE)]! + 128]!;
    });
    return found ? value : coarse(lat, lng);
  };

  return {
    width,
    height,
    elevationAt,
    isLand: (lat, lng) => elevationAt(lat, lng) > 0,
    setFine: (source) => {
      fine = source;
    },
    addTile: (name, tileBytes) => {
      const [tx = 0, ty = 0] = name.split("_").map(Number);
      tiles.set(ty * tilesAcross + tx, decode(tileBytes).codes);
    },
  };
}

/** Descarga y descomprime un fichero del terreno. */
export async function fetchPacked(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`terreno: ${response.status}`);
  const plain = response.body.pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}

export async function loadTerrain(url: string): Promise<Terrain> {
  return parseTerrain(await fetchPacked(url));
}
