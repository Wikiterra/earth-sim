/**
 * cielo-carta.ts — paso de coordenadas reales del cielo al marco celeste del
 * simulador y a la escena (port de `earth-sim-godot/core/sky_coords.gd`).
 *
 * El marco celeste del modelo tiene x hacia el equinoccio y z hacia el polo
 * norte celeste: su longitud es la ascensión recta y su latitud la declinación.
 * La posición en la escena gira con el cielo del simulador (EarthRotAngle).
 */

import { domeCoord, luminaryScenePos } from "./astro";
import type { Vec3 } from "./vec3";
import type { Forma } from "./geometria-mundo";
import { ecuatorialDeFecha, type EstrellaFija } from "./natal";

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);
const posMod = (a: number, b: number) => ((a % b) + b) % b;

export interface LatLng {
  lat: number;
  lng: number;
}

/** {ra, dec} (grados, ra en [0, 360)) de un punto eclíptico con oblicuidad eps. */
export function eclipticToEquatorial(lon: number, lat: number, eps: number): { ra: number; dec: number } {
  const l = rad(lon);
  const b = rad(lat);
  const e = rad(eps);
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = Math.asin(clamp(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l), -1, 1));
  return { ra: posMod(deg(ra), 360), dec: deg(dec) };
}

/** {lat, lng} celestes del simulador para una ascensión recta y declinación reales. */
export function toSimCelest(ra: number, dec: number): LatLng {
  return { lat: dec, lng: posMod(ra + 180, 360) - 180 };
}

/** Punto eclíptico (lon, lat) -> {lat, lng} celestes del simulador. */
export function eclipticToSim(lon: number, lat: number, eps: number): LatLng {
  const eq = eclipticToEquatorial(lon, lat, eps);
  return toSimCelest(eq.ra, eq.dec);
}

/** Posición en la escena de un punto celeste, como el sol y la luna del modelo. */
export function scenePos(
  shape: Forma,
  celestLL: LatLng,
  domeSize: number,
  domeHeight: number,
  rot: number,
): Vec3 {
  const dome = domeCoord(celestLL.lat, celestLL.lng, domeSize, domeHeight);
  return luminaryScenePos(shape, celestLL, dome, rot, domeHeight);
}

/** Puntos {lat, lng} celestes del paralelo eclíptico de latitud `beta`. */
export function eclipticBand(eps: number, beta: number, samples: number): LatLng[] {
  const out: LatLng[] = [];
  for (let i = 0; i < samples; i += 1) out.push(eclipticToSim((360 * i) / samples, beta, eps));
  return out;
}

/** Posición de una estrella del catálogo en la escena para la fecha dada. */
export function fixedStarScenePos(
  estrella: EstrellaFija,
  jdTT: number,
  eps: number,
  shape: Forma,
  domeSize: number,
  domeHeight: number,
  rot: number,
): Vec3 {
  void eps;
  const eq = ecuatorialDeFecha(estrella, jdTT);
  return scenePos(shape, toSimCelest(eq.ra, eq.dec), domeSize, domeHeight, rot);
}
