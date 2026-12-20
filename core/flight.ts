/**
 * flight.ts — el vuelo del héroe: sin botón de volar. En el suelo se anda en el
 * plano (4 direcciones); al despegar se vuela libre en 3D hacia donde se mira.
 * También calcula el salto en arco a un punto lejano.
 */

import { EYE_HEIGHT_M, MAX_ALTITUDE_M, MIN_ALTITUDE_M } from "./walker";

/** Ojo por encima de esto: está en el aire. */
export const AIRBORNE_M = EYE_HEIGHT_M + 0.3;
/** Altura a la que se despega al volar mirando al frente desde el suelo. */
export const TAKEOFF_M = 6;
/** Cabeceo (grados) desde el que avanzar por el suelo despega. */
export const TAKEOFF_PITCH = 12;
/** Salto a pie: velocidad inicial (m/s) y gravedad (m/s²). */
export const JUMP_MPS = 5.6;
export const GRAVITY_MPS2 = 13;
const FLIGHT_MPS = 20;
const TURBO = 6;

/** Fase del héroe: a pie, saltando o volando. */
export type HeroPhase = "walk" | "jump" | "fly";

/** En el suelo (o a ras de él) se anda en el plano; en el aire se vuela en 3D. */
export type MoveMode = "ground" | "air";

export function moveMode(altitude: number): MoveMode {
  return altitude > AIRBORNE_M ? "air" : "ground";
}

/**
 * ¿Despega solo? En el suelo, avanzando con el turbo puesto o mirando hacia
 * arriba (cabeceo ≥ TAKEOFF_PITCH). Retrocediendo o quieto, no.
 */
export function takesOff(altitude: number, pitch: number, forward: number, turbo: boolean): boolean {
  return moveMode(altitude) === "ground" && forward > 0 && (turbo || pitch >= TAKEOFF_PITCH);
}

export function flightSpeed(altitude: number, turbo: boolean): number {
  return Math.max(FLIGHT_MPS, altitude * 0.5) * (turbo ? TURBO : 1);
}

/** Un paso de vuelo libre: nueva altura y velocidad sobre el suelo, según el cabeceo (grados). */
export function fly(altitude: number, pitch: number, turbo: boolean, dt: number): { altitude: number; ground: number } {
  const speed = flightSpeed(altitude, turbo);
  const angle = (pitch * Math.PI) / 180;
  let next = altitude + speed * Math.sin(angle) * dt;
  // Despegue: mirando al frente desde el suelo se sube hasta librarlo.
  if (pitch > -5 && next < TAKEOFF_M) next = Math.min(TAKEOFF_M, Math.max(next, altitude + FLIGHT_MPS * dt));
  return { altitude: Math.min(Math.max(next, Math.min(altitude, EYE_HEIGHT_M), MIN_ALTITUDE_M), MAX_ALTITUDE_M), ground: speed * Math.cos(angle) };
}

export interface Jump {
  /** Segundos que dura. */
  seconds: number;
  /** Metros que sube por encima de la altura de partida. */
  peak: number;
}

export function jumpPlan(distance: number): Jump {
  return { seconds: Math.min(1.5 + distance / 8000, 3), peak: Math.min(Math.max(distance * 0.12, 8), 400) };
}

/** Altura en el instante `t` (0..1) del salto: sale y aterriza en `base`. */
export function jumpAltitude(base: number, peak: number, t: number): number {
  return Math.min(base + peak * Math.sin(Math.PI * Math.min(Math.max(t, 0), 1)), MAX_ALTITUDE_M);
}
