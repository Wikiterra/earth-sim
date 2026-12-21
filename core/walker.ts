/**
 * walker.ts — primera persona: estado y paso.
 *
 * Port de `earth-sim-godot/core/walker.gd` (que a su vez porta
 * `jsgraph-vendor/src/core/walker.ts` y `destinationPoint` de geo.ts). El estado
 * es geográfico ({lat, lng, heading, pitch} en grados), así que el mismo paso
 * sirve para disco, rectángulo y esfera: la forma solo decide dónde se dibuja.
 * heading: 0 = norte, 90 = este. pitch: + = arriba.
 */

import { RADIUS_FE } from "./astro";
import { wrapLng } from "./world-geometry";

export const PITCH_LIMIT = 89;
/** Radio de la esfera sobre la que se mide lo andado (m). */
export const PLANET_RADIUS_M = 6371000;
export const EYE_HEIGHT_M = 1.7;
/** Campo vertical en tercera persona; acercar por debajo del mínimo pasa a primera. */
export const WALK_FOV = 62;
export const WALK_FOV_MIN = 40;
export const WALK_FOV_MAX = 70;
/** Altura del ojo: del suelo al techo más alto posible del domo. */
export const MIN_ALTITUDE_M = 0;
export const MAX_ALTITUDE_M = 20_015_000;

/**
 * Techo de vuelo (m): la superficie del domo sobre el observador. En el globo es
 * una esfera a `domeHeight` km del suelo y en el rectángulo un techo plano; en el
 * disco es una semiesfera achatada, más baja cerca del borde.
 */
export function ceilingAltitude(
  shape: "disc" | "rect" | "sphere",
  lat: number,
  domeSize: number,
  domeHeightKm: number,
  radiusKm: number,
): number {
  const height = domeHeightKm * 1000;
  if (shape !== "disc") return height;
  const radius = domeSize * radiusKm;
  const reach = ((90 - lat) / 180) * radiusKm;
  return Math.max(1000, (height * Math.sqrt(Math.max(radius * radius - reach * reach, 0))) / radius);
}
/** Velocidad vertical mínima al volar. */
export const ASCENT_MPS = 5;
/** Codo de la escala de altura: por debajo es casi lineal, por encima logarítmica. */
const ALTITUDE_KNEE_M = 2;
/** Velocidad al andar, en m/s. */
export const WALK_MPS = 1.5;
/** Velocidad con Mayúsculas. */
export const RUN_MPS = 12;

export interface Walker {
  lat: number;
  lng: number;
  heading: number;
  pitch: number;
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

/** Avanza `dt` segundos: gira y anda `velocidad_mps · dt` por el rumbo compuesto. */
export function step(
  state: Walker,
  forward: number,
  strafe: number,
  turnRate: number,
  pitchRate: number,
  dt: number,
  speedMps: number,
): Walker {
  const next: Walker = {
    lat: state.lat,
    lng: state.lng,
    heading: (((state.heading + turnRate * dt) % 360) + 360) % 360,
    pitch: clamp(state.pitch + pitchRate * dt, -PITCH_LIMIT, PITCH_LIMIT),
  };
  const thrust = Math.hypot(forward, strafe);
  if (thrust <= 1e-9 || dt <= 0) return next;

  // Geodesia directa sobre la esfera: punto a `delta` radianes por el rumbo `theta`.
  const theta = rad(next.heading) + Math.atan2(strafe, forward);
  const delta = (speedMps * Math.min(1, thrust) * dt) / PLANET_RADIUS_M;
  const phi = rad(state.lat);
  const sinPhi2 = Math.sin(phi) * Math.cos(delta) + Math.cos(phi) * Math.sin(delta) * Math.cos(theta);
  const lam2 =
    rad(state.lng) + Math.atan2(Math.sin(theta) * Math.sin(delta) * Math.cos(phi), Math.cos(delta) - Math.sin(phi) * sinPhi2);
  next.lat = deg(Math.asin(clamp(sinPhi2, -1, 1)));
  next.lng = wrapLng(deg(lam2));
  return next;
}

/** Metros reales a km del modelo: la Tierra del modelo tiene radio RADIUS_FE. */
export function realMetersToKm(meters: number): number {
  return (meters / PLANET_RADIUS_M) * RADIUS_FE;
}

/** Altura del ojo a la escala del modelo (km). */
export function eyeHeightKm(heightM = EYE_HEIGHT_M): number {
  return realMetersToKm(heightM);
}

/**
 * Altura (m) desde una fracción 0..1 del control de altura. Escala logarítmica:
 * las alturas corrientes ocupan casi todo el recorrido (media barra ≈ 150 m,
 * tres cuartos ≈ 1,4 km) y las grandes se comprimen arriba.
 */
export function altitudeFromFraction(fraction: number): number {
  const t = clamp(fraction, 0, 1);
  if (t >= 1) return MAX_ALTITUDE_M;
  return ALTITUDE_KNEE_M * ((1 + MAX_ALTITUDE_M / ALTITUDE_KNEE_M) ** t - 1);
}

/** Inversa de `altitudeFromFraction`: altura en metros -> fracción 0..1. */
export function fractionFromAltitude(heightM: number): number {
  const h = clamp(heightM, MIN_ALTITUDE_M, MAX_ALTITUDE_M);
  return Math.log1p(h / ALTITUDE_KNEE_M) / Math.log1p(MAX_ALTITUDE_M / ALTITUDE_KNEE_M);
}

/** Metros por segundo al subir o bajar: proporcional a la altura, para no tardar minutos. */
export function climbSpeed(heightM: number): number {
  return Math.max(ASCENT_MPS, heightM * 0.7);
}

/** Dirección de la mirada en coordenadas del modelo, dada la base tangente. */
export function lookDirection(
  base: { north: number[]; east: number[]; up: number[] },
  heading: number,
  pitch: number,
): number[] {
  const h = rad(heading);
  const p = rad(pitch);
  return [0, 1, 2].map(
    (axisIndex) =>
      (base.north[axisIndex] ?? 0) * Math.cos(p) * Math.cos(h) +
      (base.east[axisIndex] ?? 0) * Math.cos(p) * Math.sin(h) +
      (base.up[axisIndex] ?? 0) * Math.sin(p),
  );
}

/** A pie se anda ligero; volando, tanto más deprisa cuanto más alto. */
export function walkSpeed(altitude: number, turbo: boolean): number {
  return (6 + Math.max(altitude - 1.7, 0) * 0.5) * (turbo ? 3 : 1);
}
