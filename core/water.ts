/**
 * water.ts — lo medible del agua y del aire: la estela, la bruma y la flotación.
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

/** Altura del cuerpo del héroe (m). */
export const BODY_M = 1.9;
/** Hundimiento de equilibrio: medio cuerpo, como algo con la mitad de densidad que el agua. */
export const FLOAT_DEPTH_M = BODY_M / 2;
const GRAVITY = 9.81;
/** Rozamiento del agua: una parte lineal y otra con el cuadrado de la velocidad. */
const DRAG_LINEAR = 1.2;
const DRAG_SQUARE = 0.3;
const STEP_S = 1 / 120;

export interface Dive {
  /** Metros de los pies bajo la superficie. */
  depth: number;
  /** m/s, positiva hacia abajo. */
  velocity: number;
}

/** Peso contra empuje de Arquímedes (∝ parte sumergida) con el rozamiento del agua. */
export function floatStep({ depth, velocity }: Dive, dt: number): Dive {
  let d = depth;
  let v = velocity;
  for (let left = dt; left > 0; left -= STEP_S) {
    const h = Math.min(left, STEP_S);
    const under = Math.min(Math.max(d / BODY_M, 0), 1);
    const drag = under > 0 ? v * (DRAG_LINEAR + DRAG_SQUARE * Math.abs(v)) : 0;
    v += (GRAVITY * (1 - under / (FLOAT_DEPTH_M / BODY_M)) - drag) * h;
    d += v * h;
  }
  return { depth: d, velocity: v };
}
