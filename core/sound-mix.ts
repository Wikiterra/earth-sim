/** sound-mix.ts — cuánto suena cada cosa según el vuelo. Sin Web Audio. */

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

export interface Wind {
  /** Volumen 0..1. */
  gain: number;
  /** Corte del filtro (Hz): el silbido sube con la velocidad. */
  cutoff: number;
}

/**
 * Viento en los oídos: crece con la velocidad y la densidad del aire (en el
 * espacio no suena). Siempre queda una brisa a ras de suelo.
 */
export function windMix(speed: number, airRatio: number): Wind {
  const v = Math.abs(speed);
  const air = Math.sqrt(clamp(airRatio, 0, 1));
  return { gain: clamp((0.03 + (v / 300) ** 0.8) * air, 0, 0.8), cutoff: clamp(220 + v * 9, 220, 3800) };
}

/** Rumor del agua: a ras de ella, hasta unos 60 m. */
export const waterMix = (water: boolean, altitude: number): number => (water ? clamp(1 - altitude / 60, 0, 1) * 0.3 : 0);
