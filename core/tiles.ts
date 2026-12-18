/**
 * tiles.ts — cuentas de las teselas Web Mercator (las de cualquier mapa web) y
 * de la codificación «terrarium» de la elevación.
 */

export const TILE_PX = 256;
/** Más allá, la proyección Mercator no llega. */
export const MERCATOR_LAT = 85;
const EQUATOR_KM = 40_075;

export const tileX = (lng: number, z: number) => ((lng + 180) / 360) * 2 ** z;
export function tileY(lat: number, z: number): number {
  const phi = (Math.min(Math.max(lat, -MERCATOR_LAT), MERCATOR_LAT) * Math.PI) / 180;
  return ((1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2) * 2 ** z;
}
export const tileLng = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
export const tileLat = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

/** Zoom cuyo píxel se parece a los `km` pedidos en esa latitud. */
export function zoomFor(km: number, lat: number, min = 3, max = 12): number {
  const z = Math.log2((EQUATOR_KM * Math.cos((lat * Math.PI) / 180)) / (TILE_PX * Math.max(km, 1e-3)));
  return Math.min(Math.max(Math.round(z), min), max);
}

/** Metros que codifica un píxel terrarium. */
export const terrarium = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;

export interface Block {
  x: number;
  y: number;
  z: number;
  side: number;
}

/** Bloque de `side`×`side` teselas centrado en un punto, sin salirse del mundo. */
export function tileBlock(lat: number, lng: number, z: number, side: number): Block {
  const n = 2 ** z;
  const span = Math.min(side, n);
  const clamp = (v: number) => Math.min(Math.max(Math.round(v - span / 2), 0), n - span);
  return { x: clamp(tileX(lng, z)), y: clamp(tileY(lat, z)), z, side: span };
}
