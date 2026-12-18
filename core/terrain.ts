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
}

/** Interpreta los bytes ya descomprimidos. */
export function parseTerrain(bytes: Uint8Array): Terrain {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint16(0, true);
  const height = view.getUint16(2, true);
  const maxM = view.getUint16(4, true);
  if (bytes.byteLength !== 8 + width * height) throw new Error("terreno: tamaño inesperado");

  const codes = new Int8Array(width * height);
  for (let i = 0; i < codes.length; i += 1) {
    codes[i] = bytes[8 + i]! + (i % width === 0 ? 0 : codes[i - 1]!);
  }
  const metres = Float32Array.from({ length: 256 }, (_, i) => {
    const c = i - 128;
    return Math.sign(c) * (c / 127) ** 2 * maxM;
  });

  /** Interpolación bilineal entre centros de celda; el meridiano 180 se cierra. */
  const elevationAt = (lat: number, lng: number): number => {
    const x = ((((lng + 180) / 360) * width - 0.5) % width + width) % width;
    const y = Math.min(Math.max(((90 - lat) / 180) * height - 0.5, 0), height - 1);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = (x0 + 1) % width;
    const y1 = Math.min(y0 + 1, height - 1);
    const at = (cx: number, cy: number) => metres[codes[cy * width + cx]! + 128]!;
    const north = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * (x - x0);
    const south = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * (x - x0);
    return north + (south - north) * (y - y0);
  };

  return { width, height, elevationAt, isLand: (lat, lng) => elevationAt(lat, lng) > 0 };
}

/** Descarga y descomprime `elevation.dat`. */
export async function loadTerrain(url: string): Promise<Terrain> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`terreno: ${response.status}`);
  const plain = response.body.pipeThrough(new DecompressionStream("gzip"));
  return parseTerrain(new Uint8Array(await new Response(plain).arrayBuffer()));
}
