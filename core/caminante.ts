/**
 * caminante.ts — primera persona: estado y paso.
 *
 * Port de `earth-sim-godot/core/walker.gd` (que a su vez porta
 * `jsgraph-vendor/src/core/walker.ts` y `destinationPoint` de geo.ts). El estado
 * es geográfico ({lat, lng, heading, pitch} en grados), así que el mismo paso
 * sirve para disco, rectángulo y esfera: la forma solo decide dónde se dibuja.
 * heading: 0 = norte, 90 = este. pitch: + = arriba.
 */

import { RADIUS_FE } from "./astro";
import { wrapLng } from "./geometria-mundo";

export const PITCH_LIMIT = 89;
/** Radio de la esfera sobre la que se mide lo andado (m). */
export const PLANET_RADIUS_M = 6371000;
export const EYE_HEIGHT_M = 1.7;
/** Campo vertical en tercera persona; acercar por debajo del mínimo pasa a primera. */
export const WALK_FOV = 62;
export const WALK_FOV_MIN = 40;
export const WALK_FOV_MAX = 70;
/** Techo de vuelo libre: una altura personal/local, no orbital. */
export const MAX_ALTITUDE_M = 500;
/** Velocidad vertical al volar. */
export const ASCENT_MPS = 5;
/** Velocidad al andar, en m/s. */
export const WALK_MPS = 1.5;
/** Velocidad con Mayúsculas. */
export const RUN_MPS = 12;

export interface Caminante {
  lat: number;
  lng: number;
  heading: number;
  pitch: number;
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

/** Avanza `dt` segundos: gira y anda `velocidad_mps · dt` por el rumbo compuesto. */
export function paso(
  estado: Caminante,
  adelante: number,
  lateral: number,
  giroRapido: number,
  cabeceoRapido: number,
  dt: number,
  velocidadMps: number,
): Caminante {
  const siguiente: Caminante = {
    lat: estado.lat,
    lng: estado.lng,
    heading: (((estado.heading + giroRapido * dt) % 360) + 360) % 360,
    pitch: clamp(estado.pitch + cabeceoRapido * dt, -PITCH_LIMIT, PITCH_LIMIT),
  };
  const empuje = Math.hypot(adelante, lateral);
  if (empuje <= 1e-9 || dt <= 0) return siguiente;

  // Geodesia directa sobre la esfera: punto a `delta` radianes por el rumbo `theta`.
  const theta = rad(siguiente.heading) + Math.atan2(lateral, adelante);
  const delta = (velocidadMps * Math.min(1, empuje) * dt) / PLANET_RADIUS_M;
  const phi = rad(estado.lat);
  const sinPhi2 = Math.sin(phi) * Math.cos(delta) + Math.cos(phi) * Math.sin(delta) * Math.cos(theta);
  const lam2 =
    rad(estado.lng) + Math.atan2(Math.sin(theta) * Math.sin(delta) * Math.cos(phi), Math.cos(delta) - Math.sin(phi) * sinPhi2);
  siguiente.lat = deg(Math.asin(clamp(sinPhi2, -1, 1)));
  siguiente.lng = wrapLng(deg(lam2));
  return siguiente;
}

/** Metros reales a km del modelo: la Tierra del modelo tiene radio RADIUS_FE. */
export function metrosRealesAKm(metros: number): number {
  return (metros / PLANET_RADIUS_M) * RADIUS_FE;
}

/** Altura del ojo a la escala del modelo (km). */
export function alturaOjoKm(alturaM = EYE_HEIGHT_M): number {
  return metrosRealesAKm(alturaM);
}

/**
 * Altura (m) desde una fracción 0..1 del control de altura (port de
 * `altitude.gd`): arriba sube, abajo baja al suelo; escala cuadrática para que
 * cerca del suelo un píxel mueva decímetros y no metros.
 */
export function alturaDesdeFraccion(fraccion: number): number {
  const t = clamp(fraccion, 0, 1);
  const span = MAX_ALTITUDE_M - EYE_HEIGHT_M;
  return EYE_HEIGHT_M + span * t * t;
}

/** Inversa de `alturaDesdeFraccion`: altura en metros -> fracción 0..1. */
export function fraccionDesdeAltura(alturaM: number): number {
  const span = MAX_ALTITUDE_M - EYE_HEIGHT_M;
  if (span <= 0) return 0;
  return Math.sqrt((clamp(alturaM, EYE_HEIGHT_M, MAX_ALTITUDE_M) - EYE_HEIGHT_M) / span);
}

/** Dirección de la mirada en coordenadas del modelo, dada la base tangente. */
export function direccionMirada(
  base: { norte: number[]; este: number[]; arriba: number[] },
  heading: number,
  pitch: number,
): number[] {
  const h = rad(heading);
  const p = rad(pitch);
  return [0, 1, 2].map(
    (eje) =>
      (base.norte[eje] ?? 0) * Math.cos(p) * Math.cos(h) +
      (base.este[eje] ?? 0) * Math.cos(p) * Math.sin(h) +
      (base.arriba[eje] ?? 0) * Math.sin(p),
  );
}
