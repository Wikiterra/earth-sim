/**
 * shape-horizon.ts — el horizonte de cada geometría.
 *
 * - Esfera: el del globo (`horizon-view.ts`): el suelo se curva y lo tapa.
 * - Disco: suelo plano; termina en el borde, un círculo alrededor del polo norte.
 * - Rectángulo: suelo plano; termina en los lados del mapa.
 *
 * En los planos no hay caída ni parte oculta, y el borde queda bajo el nivel del
 * ojo solo `atan(h / D)`. Sin refracción: la luz va recta.
 */

import { RADIUS_FE } from "./astro";
import { viewData, flatView, type ViewData } from "./horizon-view";
import type { Shape } from "./world-geometry";

type FlatShape = Exclude<Shape, "sphere">;

const METERS_PER_DEGREE = (RADIUS_FE / 180) * 1000;

/** Metros desde el observador hasta el borde del mundo plano, mirando a `heading` (0 = norte). */
export function edgeDistance(shape: FlatShape, lat: number, lng: number, heading: number): number {
  const a = (heading * Math.PI) / 180;
  const north = Math.cos(a);
  const east = Math.sin(a);
  if (shape === "disc") {
    const radius = 180 * METERS_PER_DEGREE;
    const r = (90 - lat) * METERS_PER_DEGREE; // del polo norte, que queda al norte
    return r * north + Math.sqrt(Math.max(radius * radius - (r * east) ** 2, 0));
  }
  const along = (position: number, half: number, direction: number) =>
    Math.abs(direction) < 1e-9 ? Infinity : (Math.sign(direction) * half - position) / direction;
  return Math.max(
    0,
    Math.min(
      along(lng * METERS_PER_DEGREE, 180 * METERS_PER_DEGREE, east),
      along(lat * METERS_PER_DEGREE, 90 * METERS_PER_DEGREE, north),
    ),
  );
}

export interface Observer {
  shape: Shape;
  lat: number;
  lng: number;
  heading: number;
}

/** Las cifras del horizonte para la geometría en la que está el observador. */
export function shapeView(at: Observer, eyeHeight: number, k: number): ViewData {
  const view = viewData(eyeHeight, k);
  if (at.shape === "sphere") return view;
  // Se deja un metro de margen: justo en el borde la geometría degenera.
  const distance = Math.max(edgeDistance(at.shape, at.lat, at.lng, at.heading), 1);
  const dip = Math.atan2(view.height, distance);
  return {
    ...flatView(view),
    k: 0,
    distance,
    geometricDistance: distance,
    geometricDip: dip,
    refractedDip: dip,
    sightDrop: Math.hypot(distance, view.height),
    drop: 0,
  };
}
