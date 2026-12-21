/**
 * horizon-view.ts — números del modo Horizonte (globo): radio efectivo,
 * horizonte, puntos de la superficie, objetivos y óptica del telescopio.
 *
 * Es la única fuente para la malla, las líneas y el panel: los tres salen de
 * aquí con la misma altura del ojo y el mismo R'. Las fórmulas son las de
 * `physics.ts` (las del Horizon Simulator); aquí solo se componen.
 */

import {
  computeHorizonGeometry,
  computeHorizonRefractionAngle,
  computeObjectGeometry,
  computeRefractionCoeff,
  STANDARD_GRADIENT,
  EARTH_RADIUS_M,
  type ObjectGeometry,
} from "./physics";

/** Cómo se elige k: de la presión y temperatura, o un valor fijo. */
// 0.5: aire sobre agua fría, asoma lo oculto. -0.2: sobre suelo caliente, se esconde más.
export const REFRACTIONS = ["pt", "0", "0.13", "0.17", "0.5", "-0.2"] as const;
export type Refraction = (typeof REFRACTIONS)[number];

/** Focal del telescopio, en mm equivalentes a 35 mm. */
export const FOCAL_MIN_MM = 20;
export const FOCAL_MAX_MM = 3000;
/** Focal al entrar en primera persona y al coger los prismáticos. */
export const FOCAL_FIRST_PERSON_MM = 28;
export const FOCAL_BINOCULARS_MM = 200;
/** A partir de aquí la vista se enmarca como unos prismáticos. */
export const FOCAL_FRAME_MM = 100;
/** Con el ojo a ras de suelo la geometría degenera: se calcula a 10 cm. */
const MIN_VIEW_HEIGHT_M = 0.1;
/** Radio con el que la curvatura no se aprecia: el suelo de disco y rectángulo. */
const FLAT_EARTH_RADIUS_M = 1e12;
/** Semidiagonal del fotograma de 35 mm (diagonal 43,2 mm, como la web). */
const HALF_DIAGONAL_MM = 21.6;

export function refractionCoefficient(mode: string, pressureMbar: number, temperatureK: number): number {
  const fixed = Number(mode);
  if (mode !== "pt" && Number.isFinite(fixed)) return fixed;
  return computeRefractionCoeff(pressureMbar, temperatureK, STANDARD_GRADIENT);
}

export interface ViewData {
  height: number;
  k: number;
  /** R' = R / (1 − k) */
  radius: number;
  /** Caída del horizonte bajo el nivel del ojo, en radianes. */
  geometricDip: number;
  refractedDip: number;
  /** Distancia al horizonte sobre la superficie, en metros. */
  geometricDistance: number;
  distance: number;
  /** Visual recta del ojo al horizonte. */
  sightDrop: number;
  /** Caída del horizonte respecto al suelo del observador. */
  drop: number;
}

export function viewData(eyeHeight: number, k: number): ViewData {
  const height = Math.max(eyeHeight, MIN_VIEW_HEIGHT_M);
  const radius = EARTH_RADIUS_M / (1 - k);
  const geometricHorizon = computeHorizonGeometry(EARTH_RADIUS_M, height);
  const refractedHorizon = computeHorizonGeometry(radius, height);
  return {
    height,
    k,
    radius,
    geometricDip: geometricHorizon.horizDropAnglFromEyeLvl,
    refractedDip: refractedHorizon.horizDropAnglFromEyeLvl,
    geometricDistance: geometricHorizon.horizSurfDist,
    distance: refractedHorizon.horizSurfDist,
    sightDrop: refractedHorizon.horizDistLineOfSight,
    drop: refractedHorizon.horizDropFromObsSurf,
  };
}

/**
 * Punto de la superficie a `distance` metros (por el arco) del pie del
 * observador: cuánto avanza en horizontal y cuánto queda bajo su plano
 * tangente. `2R·sin²` no pierde precisión a distancias cortas.
 */
export function surfacePoint(distance: number, radius: number): { ahead: number; drop: number; angle: number } {
  const angle = distance / radius;
  const s = Math.sin(angle / 2);
  return { ahead: radius * Math.sin(angle), drop: 2 * radius * s * s, angle };
}

/** Parte visible y oculta de un objetivo vertical de `size` metros. */
export function targetData(distance: number, size: number, view: ViewData): ObjectGeometry {
  // En suelo plano no hay nada que tape: la base queda donde está.
  if (view.radius >= FLAT_EARTH_RADIUS_M) return { objHidden: 0, objDropFromObsSurf: 0, bulge: 0, objLiftAbs: 0 } as ObjectGeometry;
  const refractionAngle = computeHorizonRefractionAngle(
    EARTH_RADIUS_M,
    view.radius,
    view.height,
    view.distance,
    view.k,
  );
  const g = computeObjectGeometry(
    distance,
    0,
    size,
    view.radius,
    EARTH_RADIUS_M,
    view.height,
    view.refractedDip,
    refractionAngle,
    view.k,
  );
  // Un objetivo entero bajo el horizonte oculta como mucho su propia altura.
  return { ...g, objHidden: Math.min(g.objHidden, size) };
}

/** Campo vertical (grados) de una focal en un lienzo de la relación de aspecto dada. */
export function verticalFov(focalMm: number, aspect: number): number {
  const tangent = HALF_DIAGONAL_MM / focalMm / Math.sqrt(1 + aspect * aspect);
  return (2 * Math.atan(tangent) * 180) / Math.PI;
}

/** Focal equivalente (mm, 35 mm) de un campo vertical en grados; inversa de `verticalFov`. */
export function focalFromVerticalFov(fovDeg: number, aspect: number): number {
  const tangent = Math.tan((fovDeg * Math.PI) / 360);
  return HALF_DIAGONAL_MM / (Math.max(tangent, 1e-9) * Math.sqrt(1 + aspect * aspect));
}

/** Visibilidad meteorológica por defecto (alcance óptico, MOR) en metros: aire limpio. */
export const DEFAULT_VISIBILITY_M = 100_000;

export interface OpticalHorizon {
  /** Distancia al horizonte que de verdad se ve: la geométrica, recortada por la visibilidad. */
  distance: number;
  /** Caída de ese horizonte bajo el nivel del ojo (rad). */
  dip: number;
  /** `geometry` si manda la curvatura; `visibility` si el medio la corta antes. */
  limitedBy: "geometry" | "visibility";
  /** Visibilidad del medio usada (m). */
  visibility: number;
}

/**
 * Horizonte óptico: el geométrico/refractado, pero el medio (su visibilidad
 * meteorológica) corta la vista antes si no da para tanto. En los mundos
 * planos el borde está a decenas de miles de km: manda la visibilidad.
 */
/** Cada tantos metros de subida la visibilidad se multiplica por e: la bruma está abajo. */
const HAZE_HEIGHT_M = 4000;
/** Tope: media vuelta al mundo. */
const MAX_VISIBILITY_M = 20_000_000;

/** Visibilidad desde una altura, a partir de la que hay a ras de suelo. La usan el dibujo y el panel. */
export function visibilityAt(groundVisibilityM: number, altitudeM: number): number {
  const clear = groundVisibilityM * Math.exp(Math.max(altitudeM, 0) / HAZE_HEIGHT_M);
  return Math.min(clear, Math.max(MAX_VISIBILITY_M, groundVisibilityM));
}

export function opticalHorizon(view: ViewData, visibilityM: number): OpticalHorizon {
  const visibility = Math.max(visibilityM, 1);
  if (visibility >= view.distance) {
    return { distance: view.distance, dip: view.refractedDip, limitedBy: "geometry", visibility };
  }
  return {
    distance: visibility,
    // El rayo que llega a la distancia de visibilidad cae bajo el ojo atan(h / d).
    dip: Math.atan2(view.height, visibility),
    limitedBy: "visibility",
    visibility,
  };
}

/**
 * Cabeceo (grados) y focal con los que el objetivo ocupa cerca de un tercio del
 * alto del lienzo, centrado en su parte visible.
 */
export function frameTarget(
  distance: number,
  size: number,
  view: ViewData,
  aspect: number,
): { pitchAngle: number; focal: number } {
  const elevationOf = (heightAboveBase: number) => {
    const p = surfacePoint(distance, view.radius);
    const ahead = p.ahead + heightAboveBase * Math.sin(p.angle);
    const rise = -p.drop + heightAboveBase * Math.cos(p.angle) - view.height;
    return Math.atan2(rise, ahead);
  };
  const hiddenPart = targetData(distance, size, view).objHidden;
  const low = elevationOf(hiddenPart);
  const up = elevationOf(size);
  // Si no se ve nada, se encuadra el punto del horizonte tras el que está.
  const middle = hiddenPart >= size ? -view.refractedDip : (low + up) / 2;
  const angular = Math.max(elevationOf(size) - elevationOf(0), 1e-6);
  const fov = (Math.min(angular * 3, Math.PI / 3) * 180) / Math.PI;
  const tangent = Math.tan((fov * Math.PI) / 360);
  const focal = HALF_DIAGONAL_MM / (tangent * Math.sqrt(1 + aspect * aspect));
  return { pitchAngle: (middle * 180) / Math.PI, focal: Math.min(Math.max(focal, FOCAL_MIN_MM), FOCAL_MAX_MM) };
}

/**
 * La misma vista sobre un suelo plano: sin caída ni horizonte que se hunda. La
 * malla llega más lejos para que su borde quede a la altura del ojo.
 */
export function flatView(view: ViewData): ViewData {
  return { ...view, radius: FLAT_EARTH_RADIUS_M, distance: view.distance * 6, geometricDip: 0, refractedDip: 0 };
}
