/**
 * water.ts — lo medible del agua y del aire que se ve: la estela y la bruma.
 * El shader del suelo (world/landscape.ts) usa estas mismas constantes.
 */

/** Tangente del semiángulo de Kelvin (19,47°): así se abre cualquier estela. */
export const KELVIN_TAN = Math.tan(Math.asin(1 / 3));
/** Koschmieder: a la distancia de visibilidad queda un 2 % de contraste. */
export const HAZE_EXTINCTION = -Math.log(0.02);
/** Por encima de esta altura el vuelo ya no levanta agua (m). */
const WAKE_CEILING_M = 30;

export interface Wake {
  /** 0..1. */
  strength: number;
  /** Metros de estela por detrás. */
  length: number;
}

export function wake(speed: number, altitude: number): Wake {
  const near = Math.min(Math.max(1 - altitude / WAKE_CEILING_M, 0), 1);
  const fast = Math.min(Math.max((speed - 8) / 60, 0), 1);
  return { strength: near * fast, length: Math.min(speed * 4, 900) };
}
