/**
 * space.ts — frontera modelo → three.
 *
 * El modelo trabaja en km con z hacia arriba y en 64 bits; three usa Y hacia
 * arriba y float32. Se mantiene 1 unidad = 1000 km (0,001 por km) para que toda
 * la escena orbital (~20-40 unidades) quede lejos del límite de precisión.
 */

import { Vector3 } from "three";
import type { ModelPoint } from "../core/world-geometry";

export const UNITS_PER_KM = 0.001;
/** Relación de aspecto a partir de la cual el zoom de arranque (1,4) deja ver el mundo entero a lo ancho. */
export const FIT_ASPECT = 1.4;
/** Campo de visión vertical mínimo de la cámara orbital; por debajo no baja. */
export const ORBIT_MIN_FOV = 1;

const degreesText = (r: number) => (r * 180) / Math.PI;
const radiansValue = (d: number) => (d * Math.PI) / 180;

/** Punto del modelo (km, z arriba) a coordenadas de three, en unidades de escena. */
export function aThree(p: ModelPoint | readonly number[]): Vector3 {
  return new Vector3(p[0] ?? 0, p[2] ?? 0, -(p[1] ?? 0)).multiplyScalar(UNITS_PER_KM);
}

/** Dirección del modelo a three, sin escalar (para luces y normales). */
export function directionToThree(v: readonly number[]): Vector3 {
  return new Vector3(v[0] ?? 0, v[2] ?? 0, -(v[1] ?? 0));
}

/** Grados (modelo) a radianes, para cámaras y luces. */
export const toRadians = radiansValue;
/** Radianes a grados. */
export const toDegrees = degreesText;

/** El mapa se dibuja bastante más pequeño (62 %) para dejar aire alrededor en la interfaz. */
export const MAP_SCALE = 0.62;

/** Zoom de la cámara: en ventanas más estrechas que FIT_ASPECT se reduce para no recortar el mundo. */
export function effectiveZoom(zoom: number, aspect: number): number {
  return zoom * MAP_SCALE * Math.min(1, aspect / FIT_ASPECT);
}

/**
 * Vista orbital para un zoom dado. Mientras el campo cabe por encima del mínimo
 * de la cámara se estrecha el fov; cuando llega al mínimo se acerca la cámara en
 * la misma dirección (`scale` < 1 sobre el ojo en km).
 */
export function orbitalView(eyeDistance: number, zoom: number): { fov: number; scale: number } {
  const alpha0 = Math.asin(Math.min(Math.max(20015 / Math.max(eyeDistance, 20015), 0), 1));
  const requiredFov = degreesText(2 * Math.atan(Math.tan(alpha0) / Math.max(zoom, 0.001)));
  if (requiredFov >= ORBIT_MIN_FOV) return { fov: requiredFov, scale: 1 };
  const alpha = Math.atan(zoom * Math.tan(radiansValue(ORBIT_MIN_FOV) / 2));
  return { fov: ORBIT_MIN_FOV, scale: Math.sin(alpha0) / Math.sin(alpha) };
}
