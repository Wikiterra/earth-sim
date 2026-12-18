/**
 * coords.ts — cómo se nombra un punto y cómo se escriben las cifras.
 *
 * En la esfera, latitud y longitud. En los mundos planos, kilómetros (x, z):
 * - `rect`: origen en (0°, 0°); x hacia el este, z hacia el norte.
 * - `disc`: origen también en (0°, 0°), con x hacia el este y z hacia el norte
 *   por Greenwich; el polo norte, centro del disco, queda en (0, 10 008). Las
 *   distancias solo son exactas a lo largo de los radios desde el polo.
 */

import { RADIUS_FE } from "./astro";
import type { Shape } from "./world-geometry";

const KM_PER_DEGREE = RADIUS_FE / 180;

export function planeCoords(shape: Exclude<Shape, "sphere">, lat: number, lng: number): { x: number; z: number } {
  if (shape === "rect") return { x: lng * KM_PER_DEGREE, z: lat * KM_PER_DEGREE };
  const r = (90 - lat) * KM_PER_DEGREE;
  const a = (lng * Math.PI) / 180;
  return { x: r * Math.sin(a), z: 90 * KM_PER_DEGREE - r * Math.cos(a) };
}

/** `5°30'43.44"N` */
export function dms(value: number, positive: string, negative: string): string {
  // Se redondea en centésimas de segundo antes de repartir: nunca sale 60.00".
  const total = Math.round(Math.abs(value) * 360_000);
  const degrees = Math.floor(total / 360_000);
  const minutes = Math.floor(total / 6000) % 60;
  const seconds = (total % 6000) / 100;
  return `${degrees}°${minutes}'${seconds.toFixed(2)}"${value < 0 && total > 0 ? negative : positive}`;
}

export const THOUSANDS = ["comma", "dot", "semicolon"] as const;
export type Thousands = (typeof THOUSANDS)[number];

let thousands: Thousands = "comma";

export function setThousands(value: Thousands): void {
  thousands = value;
}

/** Cifra con separador de miles; con punto de miles, los decimales van con coma. */
export function formatNumber(value: number, decimals = 0): string {
  const [whole = "0", fraction] = Math.abs(value).toFixed(decimals).split(".");
  const group = { comma: ",", dot: ".", semicolon: ";" }[thousands];
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const sign = value < 0 && Number(value.toFixed(decimals)) !== 0 ? "−" : "";
  return `${sign}${grouped}${fraction ? `${thousands === "dot" ? "," : "."}${fraction}` : ""}`;
}

/** La longitud redonda (1, 2 o 5 × 10ⁿ) más larga que cabe en `maxPx`. */
export function scaleBar(metersPerPixel: number, maxPx: number): { meters: number; px: number } {
  const limit = metersPerPixel * maxPx;
  const power = 10 ** Math.floor(Math.log10(limit));
  const meters = [5, 2, 1].map((k) => k * power).find((m) => m <= limit) ?? power;
  return { meters, px: meters / metersPerPixel };
}
