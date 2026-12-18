/**
 * local-terrain.ts — el suelo que se ve a pie: la elevación real más un detalle
 * inventado donde los datos ya dicen que el terreno es abrupto. Los datos van
 * por celdas de unos 9 km alrededor del personaje; la forma grande es la real y lo fino, no.
 */

import type { Terrain } from "./terrain";

const DEG = Math.PI / 180;
const M_PER_DEGREE = 111_320;
/** Distancia (grados) a la que se mide lo abrupto del terreno: una celda. */
const PROBE_DEG = 1 / 6;
const OCTAVES = [
  { wave: 9000, weight: 0.55 },
  { wave: 3200, weight: 0.3 },
  { wave: 1100, weight: 0.15 },
] as const;

/** Punto a `metres` del origen con ese rumbo (esfera), en grados. */
export function offsetPoint(lat: number, lng: number, bearing: number, metres: number): { lat: number; lng: number } {
  const d = metres / 6_371_000;
  const phi = lat * DEG;
  const theta = bearing * DEG;
  const sinLat = Math.sin(phi) * Math.cos(d) + Math.cos(phi) * Math.sin(d) * Math.cos(theta);
  const phi2 = Math.asin(Math.min(Math.max(sinLat, -1), 1));
  const dLng = Math.atan2(Math.sin(theta) * Math.sin(d) * Math.cos(phi), Math.cos(d) - Math.sin(phi) * sinLat);
  return { lat: phi2 / DEG, lng: ((lng + dLng / DEG + 540) % 360) - 180 };
}

/** Ruido de valor en −1…1, anclado al mundo. */
function noise(x: number, y: number): number {
  const hash = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const bottom = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return top + (bottom - top) * v;
}

export interface Ground {
  /** Cota de la superficie que se ve (m): en el agua, 0. */
  height: number;
  water: boolean;
}

export function groundAt(terrain: Terrain, lat: number, lng: number): Ground {
  const base = terrain.elevationAt(lat, lng);
  if (base <= 0) return { height: 0, water: true };
  const rugged =
    Math.abs(terrain.elevationAt(lat + PROBE_DEG, lng) - base) + Math.abs(terrain.elevationAt(lat, lng + PROBE_DEG) - base);
  const x = lng * M_PER_DEGREE * Math.cos(lat * DEG);
  const y = lat * M_PER_DEGREE;
  let detail = 0;
  for (const { wave, weight } of OCTAVES) detail += weight * noise(x / wave, y / wave);
  // Junto a la orilla el detalle se apaga: no crea ni borra costa.
  return { height: Math.max(0.5, base + detail * Math.min(rugged, 1500) * 0.5 * Math.min(base / 100, 1)), water: false };
}
