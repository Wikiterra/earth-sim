/**
 * flight.ts — el vuelo del héroe: sin botón de volar. En el suelo se anda en el
 * plano (4 direcciones); al despegar se vuela libre en 3D hacia donde se mira.
 * También calcula el salto en arco a un punto lejano.
 */

import { standardAtmosphere } from "./atmosphere";
import { EYE_HEIGHT_M, MAX_ALTITUDE_M, MIN_ALTITUDE_M } from "./walker";

/** Ojo por encima de esto: está en el aire. */
export const AIRBORNE_M = EYE_HEIGHT_M + 0.3;
/** Altura a la que se despega al volar mirando al frente desde el suelo. */
export const TAKEOFF_M = 6;
/** Cabeceo (grados) desde el que avanzar por el suelo despega. */
export const TAKEOFF_PITCH = 12;
/** Salto a pie: velocidad inicial (m/s). */
export const JUMP_MPS = 5.6;
export const GRAVITY_MPS2 = 9.81;
/** Velocidad límite de caída del cuerpo humano (m/s). */
export const TERMINAL_MPS = 55;
/**
 * El empuje del héroe es ficticio; lo demás no. `top` es la velocidad a la que,
 * en horizontal y a nivel del mar, el arrastre iguala al empuje (m/s).
 */
const CRUISE = { thrust: 18, top: 65 };
const TURBO = { thrust: 90, top: 480 };
/** Freno en el aire al soltar el avance (m/s²), hasta quedar flotando. */
const BRAKE_MPS2 = 25;
const REVERSE_MPS = 15;
const MAX_SPEED_MPS = 12_000;
/** Subida del despegue mirando al frente (m/s). */
const LIFT_MPS = 20;
const SEA_DENSITY = 1.225;

/** Densidad del aire respecto a la del nivel del mar (atmósfera estándar). */
export function airRatio(altitude: number): number {
  return standardAtmosphere(altitude).densityKgM3 / SEA_DENSITY;
}

/** Velocidad del sonido (m/s): depende solo de la temperatura del aire. */
export function soundSpeed(altitude: number): number {
  return Math.sqrt(1.4 * 287.05 * standardAtmosphere(altitude).temperatureK);
}

export interface Thrust {
  /** Avance −1..1. */
  throttle: number;
  turbo: boolean;
  /** Cabeceo en grados. */
  pitch: number;
  altitude: number;
}

/**
 * Un paso de la velocidad a lo largo de la mirada: empuje, arrastre ∝ densidad·v²
 * y gravedad (subir frena, picar acelera). Sin avance, frena hasta flotar.
 * Negativa = retrocediendo.
 */
export function flightStep(speed: number, { throttle, turbo, pitch, altitude }: Thrust, dt: number): number {
  const engine = turbo && throttle > 0 ? TURBO : CRUISE;
  const drag = (engine.thrust / engine.top ** 2) * airRatio(altitude);
  if (throttle > 0.05) {
    const gravity = GRAVITY_MPS2 * Math.sin((pitch * Math.PI) / 180);
    const pushed = speed + (engine.thrust * throttle - gravity) * dt;
    // Arrastre implícito: estable aunque se suelte el turbo a mucha velocidad.
    return Math.min(pushed / (1 + drag * Math.abs(speed) * dt), MAX_SPEED_MPS);
  }
  if (throttle < -0.05 && speed <= 0) return Math.max(speed + engine.thrust * throttle * dt, -REVERSE_MPS);
  const slowed = Math.max(0, Math.abs(speed) - (BRAKE_MPS2 + drag * speed * speed) * dt);
  return Math.sign(speed) * slowed;
}

/** Caída libre con arrastre: la velocidad vertical del salto un paso después. */
export function fallStep(vy: number, dt: number): number {
  return vy + GRAVITY_MPS2 * ((-vy * Math.abs(vy)) / TERMINAL_MPS ** 2 - 1) * dt;
}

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

/** Un paso de vuelo libre: nueva altura y velocidad sobre el suelo, según el cabeceo (grados). */
export function fly(altitude: number, pitch: number, speed: number, dt: number): { altitude: number; ground: number } {
  const angle = (pitch * Math.PI) / 180;
  let next = altitude + speed * Math.sin(angle) * dt;
  // Despegue: mirando al frente desde el suelo se sube hasta librarlo.
  if (speed > 0 && pitch > -5 && next < TAKEOFF_M) next = Math.min(TAKEOFF_M, Math.max(next, altitude + LIFT_MPS * dt));
  return { altitude: Math.min(Math.max(next, Math.min(altitude, EYE_HEIGHT_M), MIN_ALTITUDE_M), MAX_ALTITUDE_M), ground: speed * Math.cos(angle) };
}
