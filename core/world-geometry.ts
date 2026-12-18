/**
 * world-geometry.ts — forma de la SUPERFICIE del mundo.
 *
 * Port de `earth-sim-godot/core/world_geometry.gd`. Tres formas:
 *
 * - `disc`:   acimutal equidistante centrada en el polo norte; el polo sur es
 *             el borde (r = radius). Es el domo plano circular.
 * - `rect`:   plate carrée; el norte es −x y el este +y. Es el mapa plano
 *             rectangular, 1:2.
 * - `sphere`: globo con z por el polo norte.
 *
 * El mismo punto geográfico cae en una posición distinta por forma. Coordenadas
 * del MODELO en km, z hacia arriba; la conversión a Vector3 ocurre solo en `world/`.
 */

export const SHAPES = ["disc", "rect", "sphere"] as const;
export type Shape = (typeof SHAPES)[number];

/** Celdas de la malla con la que se dibuja la superficie (2° de lado). */
export const GRID_LNG = 180;
export const GRID_LAT = 90;

export type ModelPoint = [number, number, number];

export function isShape(value: unknown): value is Shape {
  return typeof value === "string" && (SHAPES as readonly string[]).includes(value);
}

export function clampLat(latDeg: number): number {
  return Math.min(Math.max(latDeg, -90), 90);
}

/** Longitud a (-180, 180]. */
export function wrapLng(lngDeg: number): number {
  const l = (((lngDeg + 180) % 360) + 360) % 360 - 180;
  return l === -180 ? 180 : l;
}

/** Posición del punto (lat, lng) en la forma pedida. No envuelve lng: en `rect`, −180 y +180 son bordes opuestos. */
export function latLngToScene(forma: Shape, radius: number, latDeg: number, lngDeg: number): ModelPoint {
  const lat = clampLat(latDeg);
  const lam = (lngDeg * Math.PI) / 180;

  if (forma === "rect") {
    return [(-radius * lat) / 180, (radius * lngDeg) / 180, 0];
  }
  if (forma === "sphere") {
    const phi = (lat * Math.PI) / 180;
    const rr = radius * Math.cos(phi);
    return [rr * Math.cos(lam), rr * Math.sin(lam), radius * Math.sin(phi)];
  }
  const r = (radius * (90 - lat)) / 180;
  return [r * Math.cos(lam), r * Math.sin(lam), 0];
}

/** Celda de la malla que contiene un punto: [i, j, fx, fy]. */
export function meshCell(latDeg: number, lngDeg: number): [number, number, number, number] {
  const x = Math.min(Math.max(((wrapLng(lngDeg) + 180) * GRID_LNG) / 360, 0), GRID_LNG);
  const y = Math.min(Math.max(((90 - clampLat(latDeg)) * GRID_LAT) / 180, 0), GRID_LAT);
  const i = Math.min(Math.floor(x), GRID_LNG - 1);
  const j = Math.min(Math.floor(y), GRID_LAT - 1);
  return [i, j, x - i, y - j];
}

/** Lleva un punto de la superficie `km` por encima de ella. */
export function raisePoint(forma: Shape, radius: number, [x, y, z]: ModelPoint, km: number): ModelPoint {
  if (forma !== "sphere") return [x, y, z + km];
  const k = 1 + km / radius;
  return [x * k, y * k, z * k];
}

/** Posición del nodo (i, j) de la malla. */
export function meshNode(forma: Shape, radius: number, i: number, j: number): ModelPoint {
  return latLngToScene(forma, radius, 90 - (j * 180) / GRID_LAT, -180 + (i * 360) / GRID_LNG);
}

/**
 * Punto de la superficie tal como se DIBUJA: la faceta de la malla, no la forma
 * ideal. En los mundos planos coinciden; en la esfera la faceta queda hasta
 * ~3 km por dentro, y un caminante tiene que pisar el suelo que ve.
 */
export function meshPoint(forma: Shape, radius: number, latDeg: number, lngDeg: number): ModelPoint {
  if (forma !== "sphere") return latLngToScene(forma, radius, latDeg, lngDeg);

  const [i, j, fxIn, fyIn] = meshCell(latDeg, lngDeg);
  const node = (di: number, dj: number): ModelPoint => meshNode(forma, radius, i + di, j + dj);

  let fx = fxIn;
  let fy = fyIn;
  let corner: ModelPoint;
  let alongX: ModelPoint;
  let alongY: ModelPoint;
  if (fx + fy <= 1) {
    corner = node(0, 0);
    alongX = node(1, 0);
    alongY = node(0, 1);
  } else {
    corner = node(1, 1);
    alongX = node(0, 1);
    alongY = node(1, 0);
    fx = 1 - fx;
    fy = 1 - fy;
  }
  return [0, 1, 2].map(
    (axisIndex) => (corner[axisIndex] ?? 0) + fx * ((alongX[axisIndex] ?? 0) - (corner[axisIndex] ?? 0)) + fy * ((alongY[axisIndex] ?? 0) - (corner[axisIndex] ?? 0)),
  ) as ModelPoint;
}
