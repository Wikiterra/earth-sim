/**
 * espacio.ts — frontera modelo → three.
 *
 * El modelo trabaja en km con z hacia arriba y en 64 bits; three usa Y hacia
 * arriba y float32. Se mantiene 1 unidad = 1000 km (0,001 por km) para que toda
 * la escena orbital (~20-40 unidades) quede lejos del límite de precisión.
 */

import { Vector3 } from "three";
import type { Punto } from "../core/geometria-mundo";

export const UNIDADES_POR_KM = 0.001;
/** Relación de aspecto a partir de la cual el zoom de arranque (1,4) deja ver el mundo entero a lo ancho. */
export const FIT_ASPECT = 1.4;
/** Campo de visión vertical mínimo de la cámara orbital; por debajo no baja. */
export const ORBIT_MIN_FOV = 1;

const grados = (r: number) => (r * 180) / Math.PI;
const radianes = (d: number) => (d * Math.PI) / 180;

/** Punto del modelo (km, z arriba) a coordenadas de three, en unidades de escena. */
export function aThree(p: Punto | readonly number[]): Vector3 {
  return new Vector3(p[0] ?? 0, p[2] ?? 0, -(p[1] ?? 0)).multiplyScalar(UNIDADES_POR_KM);
}

/** Dirección del modelo a three, sin escalar (para luces y normales). */
export function direccionAThree(v: readonly number[]): Vector3 {
  return new Vector3(v[0] ?? 0, v[2] ?? 0, -(v[1] ?? 0));
}

/** Grados (modelo) a radianes, para cámaras y luces. */
export const aRadianes = radianes;
/** Radianes a grados. */
export const aGrados = grados;

/** Zoom de la cámara: en ventanas más estrechas que FIT_ASPECT se reduce para no recortar el mundo. */
export function zoomEfectivo(zoom: number, aspecto: number): number {
  return zoom * Math.min(1, aspecto / FIT_ASPECT);
}

/**
 * Vista orbital para un zoom dado. Mientras el campo cabe por encima del mínimo
 * de la cámara se estrecha el fov; cuando llega al mínimo se acerca la cámara en
 * la misma dirección (`scale` < 1 sobre el ojo en km).
 */
export function vistaOrbital(distanciaOjo: number, zoom: number): { fov: number; scale: number } {
  const alpha0 = Math.asin(Math.min(Math.max(20015 / Math.max(distanciaOjo, 20015), 0), 1));
  const fovNecesario = grados(2 * Math.atan(Math.tan(alpha0) / Math.max(zoom, 0.001)));
  if (fovNecesario >= ORBIT_MIN_FOV) return { fov: fovNecesario, scale: 1 };
  const alpha = Math.atan(zoom * Math.tan(radianes(ORBIT_MIN_FOV) / 2));
  return { fov: ORBIT_MIN_FOV, scale: Math.sin(alpha0) / Math.sin(alpha) };
}
