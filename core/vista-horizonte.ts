/**
 * vista-horizonte.ts — números del modo Horizonte (globo): radio efectivo,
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
  GRADIENTE_ESTANDAR,
  RADIO_TIERRA_M,
  type ObjectGeometry,
} from "./physics";

/** Cómo se elige k: de la presión y temperatura, o un valor fijo. */
export const REFRACCIONES = ["pt", "0", "0.13", "0.17"] as const;
export type Refraccion = (typeof REFRACCIONES)[number];

/** Focal del telescopio, en mm equivalentes a 35 mm. */
export const FOCAL_MIN_MM = 20;
export const FOCAL_MAX_MM = 3000;
/** Focal al entrar en primera persona y al coger los prismáticos. */
export const FOCAL_PRIMERA_MM = 28;
export const FOCAL_PRISMATICOS_MM = 200;
/** A partir de aquí la vista se enmarca como unos prismáticos. */
export const FOCAL_MARCO_MM = 100;
/** Con el ojo a ras de suelo la geometría degenera: se calcula a 10 cm. */
const ALTURA_MIN_M = 0.1;
/** Semidiagonal del fotograma de 35 mm (diagonal 43,2 mm, como la web). */
const SEMIDIAGONAL_MM = 21.6;

export function coeficienteRefraccion(modo: string, presionMbar: number, temperaturaK: number): number {
  const fijo = Number(modo);
  if (modo !== "pt" && Number.isFinite(fijo)) return fijo;
  return computeRefractionCoeff(presionMbar, temperaturaK, GRADIENTE_ESTANDAR);
}

export interface DatosVista {
  altura: number;
  k: number;
  /** R' = R / (1 − k) */
  radio: number;
  /** Caída del horizonte bajo el nivel del ojo, en radianes. */
  dipGeometrico: number;
  dipRefractado: number;
  /** Distancia al horizonte sobre la superficie, en metros. */
  distanciaGeometrica: number;
  distancia: number;
  /** Visual recta del ojo al horizonte. */
  visual: number;
  /** Caída del horizonte respecto al suelo del observador. */
  caida: number;
}

export function datosVista(alturaOjo: number, k: number): DatosVista {
  const altura = Math.max(alturaOjo, ALTURA_MIN_M);
  const radio = RADIO_TIERRA_M / (1 - k);
  const geometrico = computeHorizonGeometry(RADIO_TIERRA_M, altura);
  const refractado = computeHorizonGeometry(radio, altura);
  return {
    altura,
    k,
    radio,
    dipGeometrico: geometrico.horizDropAnglFromEyeLvl,
    dipRefractado: refractado.horizDropAnglFromEyeLvl,
    distanciaGeometrica: geometrico.horizSurfDist,
    distancia: refractado.horizSurfDist,
    visual: refractado.horizDistLineOfSight,
    caida: refractado.horizDropFromObsSurf,
  };
}

/**
 * Punto de la superficie a `distancia` metros (por el arco) del pie del
 * observador: cuánto avanza en horizontal y cuánto queda bajo su plano
 * tangente. `2R·sin²` no pierde precisión a distancias cortas.
 */
export function puntoSuperficie(distancia: number, radio: number): { avance: number; caida: number; angulo: number } {
  const angulo = distancia / radio;
  const s = Math.sin(angulo / 2);
  return { avance: radio * Math.sin(angulo), caida: 2 * radio * s * s, angulo };
}

/** Parte visible y oculta de un objetivo vertical de `tamano` metros. */
export function datosObjetivo(distancia: number, tamano: number, vista: DatosVista): ObjectGeometry {
  const anguloRefraccion = computeHorizonRefractionAngle(
    RADIO_TIERRA_M,
    vista.radio,
    vista.altura,
    vista.distancia,
    vista.k,
  );
  const g = computeObjectGeometry(
    distancia,
    0,
    tamano,
    vista.radio,
    RADIO_TIERRA_M,
    vista.altura,
    vista.dipRefractado,
    anguloRefraccion,
    vista.k,
  );
  // Un objetivo entero bajo el horizonte oculta como mucho su propia altura.
  return { ...g, objHidden: Math.min(g.objHidden, tamano) };
}

/** Campo vertical (grados) de una focal en un lienzo de la relación de aspecto dada. */
export function fovVertical(focalMm: number, aspecto: number): number {
  const tangente = SEMIDIAGONAL_MM / focalMm / Math.sqrt(1 + aspecto * aspecto);
  return (2 * Math.atan(tangente) * 180) / Math.PI;
}

/**
 * Cabeceo (grados) y focal con los que el objetivo ocupa cerca de un tercio del
 * alto del lienzo, centrado en su parte visible.
 */
export function encuadrarObjetivo(
  distancia: number,
  tamano: number,
  vista: DatosVista,
  aspecto: number,
): { cabeceo: number; focal: number } {
  const elevacion = (alturaSobreBase: number) => {
    const p = puntoSuperficie(distancia, vista.radio);
    const avance = p.avance + alturaSobreBase * Math.sin(p.angulo);
    const sube = -p.caida + alturaSobreBase * Math.cos(p.angulo) - vista.altura;
    return Math.atan2(sube, avance);
  };
  const oculto = datosObjetivo(distancia, tamano, vista).objHidden;
  const abajo = elevacion(oculto);
  const arriba = elevacion(tamano);
  // Si no se ve nada, se encuadra el punto del horizonte tras el que está.
  const centro = oculto >= tamano ? -vista.dipRefractado : (abajo + arriba) / 2;
  const angular = Math.max(elevacion(tamano) - elevacion(0), 1e-6);
  const fov = (Math.min(angular * 3, Math.PI / 3) * 180) / Math.PI;
  const tangente = Math.tan((fov * Math.PI) / 360);
  const focal = SEMIDIAGONAL_MM / (tangente * Math.sqrt(1 + aspecto * aspecto));
  return { cabeceo: (centro * 180) / Math.PI, focal: Math.min(Math.max(focal, FOCAL_MIN_MM), FOCAL_MAX_MM) };
}
