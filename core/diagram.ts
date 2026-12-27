/**
 * diagram.ts — geometría de las capas de diagrama: órbitas, domo personal,
 * estrellas de muestra y rayos.
 *
 * Port de `earth-sim-godot/core/diagram.gd`: devuelve datos en vez de dibujar.
 * Una polilínea es un Array de puntos [x, y, z] del modelo (km, z arriba).
 */

import {
  RADIUS_FE,
  bodySubPoint,
  celestToLocalGlobe,
  coordToLatLng,
  domeCoord,
  earthRotAngle,
  latLngToCoord,
  localGlobeToGlobalFe,
  luminaryScenePos,
  moonCelest,
  sunCelest,
  toRange,
  unit,
  unitScaled,
} from "./astro";
import { clampLat, latLngToScene, wrapLng, type Shape, type ModelPoint } from "./world-geometry";

export const GRID_STEP = 15;
export const CURVE_STEP = 5;
export const TRACK_STEP = 0.5;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

function sub(a: ModelPoint, b: ModelPoint): ModelPoint {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a: ModelPoint, b: ModelPoint): ModelPoint {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(v: ModelPoint, k: number): ModelPoint {
  return [v[0] * k, v[1] * k, v[2] * k];
}

function length(v: ModelPoint): number {
  return Math.hypot(v[0], v[1], v[2]);
}

function unitBetween(from: ModelPoint, to: ModelPoint): ModelPoint {
  const v = sub(to, from);
  const l = length(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Paralelo del domo, en el marco del domo (sin girar con la Tierra). */
export function domeLatitude(lat: number, domeSize: number, domeHeight: number): ModelPoint[] {
  const line: ModelPoint[] = [];
  for (let lng = 0; lng <= 360 + 1e-9; lng += CURVE_STEP) line.push(domeCoord(lat, lng, domeSize, domeHeight));
  return line;
}

/** Meridiano del domo, del borde (lat -90) al cenit. */
export function domeLongitude(lng: number, domeSize: number, domeHeight: number): ModelPoint[] {
  const line: ModelPoint[] = [];
  for (let lat = -90; lat <= 90 + 1e-9; lat += CURVE_STEP / 2) line.push(domeCoord(lat, lng, domeSize, domeHeight));
  return line;
}

/** Rejilla del domo: 12 paralelos y 24 meridianos. */
export function domeGrid(domeSize: number, domeHeight: number): ModelPoint[][] {
  const lines: ModelPoint[][] = [];
  for (let lat = -90; lat < 90; lat += GRID_STEP) lines.push(domeLatitude(lat, domeSize, domeHeight));
  for (let lng = 0; lng < 360; lng += GRID_STEP) lines.push(domeLongitude(lng, domeSize, domeHeight));
  return lines;
}

/** Faldón del domo cuando es más ancho que la Tierra (dome_size > 1). */
export function domeOutline(domeSize: number, domeHeight: number): ModelPoint[][] {
  if (domeSize <= 1.0001) return [];
  const domeRadius = domeSize * RADIUS_FE;
  const top = deg(Math.acos(1 / domeSize));
  const lines: ModelPoint[][] = [groundCircle([0, 0, 0], domeRadius)];
  for (let lng = 0; lng < 360; lng += GRID_STEP) {
    const line: ModelPoint[] = [];
    const steps = Math.ceil(top / CURVE_STEP);
    for (let i = 0; i <= steps; i += 1) {
      const a = rad((top * i) / steps);
      line.push([domeRadius * Math.cos(a) * Math.cos(rad(lng)), domeRadius * Math.cos(a) * Math.sin(rad(lng)), domeHeight * Math.sin(a)]);
    }
    lines.push(line);
  }
  return lines;
}

/** Órbita completa del sol o de la luna en la escena, para la forma dada. */
export function track(isSun: boolean, dateTime: number, shape: Shape, domeSize: number, domeHeight: number): ModelPoint[] {
  const rot = earthRotAngle(dateTime);
  const line: ModelPoint[] = [];
  const stepCount = Math.floor(360 / TRACK_STEP);
  for (let i = 0; i <= stepCount; i += 1) {
    const angle = i * TRACK_STEP;
    const celest = isSun ? sunCelest(angle) : moonCelest(angle, dateTime);
    const ll = coordToLatLng(celest);
    const dome = domeCoord(ll.lat, ll.lng, domeSize, domeHeight);
    line.push(luminaryScenePos(shape, ll, dome, rot, domeHeight));
  }
  return line;
}

/** Punto del domo personal (esfera celeste local del observador) en la escena. */
export function personalDomePoint(
  lat: number,
  lng: number,
  obsLat: number,
  obsLng: number,
  rot: number,
  obsScene: ModelPoint,
  radius: number,
): ModelPoint {
  const local = celestToLocalGlobe(latLngToCoord(lat, lng, radius), obsLat, obsLng, rot);
  return localGlobeToGlobalFe(local, obsScene, obsLng);
}

/** Parte de una polilínea con z >= 0, cortando en z = 0 los segmentos que cruzan. */
export function clipAboveGround(line: readonly ModelPoint[]): ModelPoint[][] {
  const pieces: ModelPoint[][] = [];
  let piece: ModelPoint[] = [];
  for (let i = 0; i < line.length; i += 1) {
    const p = line[i]!;
    if (i > 0) {
      const q = line[i - 1]!;
      if (q[2] < 0 !== p[2] < 0) {
        const t = q[2] / (q[2] - p[2]);
        piece.push([q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t, 0]);
      }
    }
    if (p[2] >= 0) piece.push(p);
    else if (piece.length > 1) {
      pieces.push(piece);
      piece = [];
    } else piece = [];
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces;
}

/**
 * Lo que queda dentro del mundo: en el disco, bajo el domo grande; en el
 * rectángulo, entre sus cuatro bordes. La esfera no encierra nada.
 */
export function insideWorld(shape: Shape, domeSize: number, domeHeight: number): (p: ModelPoint) => boolean {
  if (shape === "sphere") return () => true;
  if (shape === "rect") return ([x, y]) => Math.abs(x) <= RADIUS_FE / 2 && Math.abs(y) <= RADIUS_FE;
  const domeRadius = domeSize * RADIUS_FE;
  return ([x, y, z]) => {
    const r = Math.hypot(x, y);
    if (r > Math.min(RADIUS_FE, domeRadius)) return false;
    return z <= (Math.sqrt(domeRadius * domeRadius - r * r) * domeHeight) / domeRadius;
  };
}

/** Partes de unas polilíneas que cumplen `inside`, cortadas en el borde. */
export function clipInside(lines: readonly ModelPoint[][], inside: (p: ModelPoint) => boolean): ModelPoint[][] {
  const pieces: ModelPoint[][] = [];
  for (const line of lines) {
    let piece: ModelPoint[] = [];
    line.forEach((p, i) => {
      const now = inside(p);
      const q = line[i - 1];
      if (q && inside(q) !== now) {
        let [a, b] = now ? [p, q] : [q, p];
        for (let k = 0; k < 20; k += 1) {
          const middle: ModelPoint = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          if (inside(middle)) a = middle;
          else b = middle;
        }
        piece.push(a);
      }
      if (now) piece.push(p);
      else {
        if (piece.length > 1) pieces.push(piece);
        piece = [];
      }
    });
    if (piece.length > 1) pieces.push(piece);
  }
  return pieces;
}

/** Paralelo celeste sobre el domo personal, recortado al suelo. */
export function personalDomeLatitude(
  lat: number,
  obsLat: number,
  obsLng: number,
  rot: number,
  obsScene: ModelPoint,
  radius: number,
): ModelPoint[][] {
  const line: ModelPoint[] = [];
  for (let lng = -180; lng <= 180 + 1e-9; lng += CURVE_STEP) {
    line.push(personalDomePoint(lat, lng, obsLat, obsLng, rot, obsScene, radius));
  }
  return clipAboveGround(line);
}

/** Rejilla del domo personal, recortada al suelo. */
export function personalDomeGrid(
  obsLat: number,
  obsLng: number,
  rot: number,
  obsScene: ModelPoint,
  radius: number,
): ModelPoint[][] {
  const lines: ModelPoint[][] = [];
  for (let lat = -90 + GRID_STEP; lat < 90; lat += GRID_STEP) {
    lines.push(...personalDomeLatitude(lat, obsLat, obsLng, rot, obsScene, radius));
  }
  for (let lng = 0; lng < 360; lng += GRID_STEP) {
    const line: ModelPoint[] = [];
    for (let lat = -90; lat <= 90 + 1e-9; lat += CURVE_STEP) {
      line.push(personalDomePoint(lat, lng, obsLat, obsLng, rot, obsScene, radius));
    }
    lines.push(...clipAboveGround(line));
  }
  return lines;
}

/** Círculo horizontal alrededor de un punto. */
export function groundCircle(center: ModelPoint, radius: number): ModelPoint[] {
  const line: ModelPoint[] = [];
  for (let a = 0; a <= 360 + 1e-9; a += CURVE_STEP) {
    line.push([center[0] + radius * Math.cos(rad(a)), center[1] + radius * Math.sin(rad(a)), center[2]]);
  }
  return line;
}

export interface TangentBasis {
  o: ModelPoint;
  n: ModelPoint;
  e: ModelPoint;
  up: ModelPoint;
}

/** Base tangente a la superficie en un punto: o = posición, n/e = norte y este unitarios. */
export function surfaceBasis(shape: Shape, lat: number, lng: number): TangentBasis {
  const step = 0.05;
  const safeLat = Math.min(Math.max(lat, -90 + step), 90 - step);
  const o = latLngToScene(shape, RADIUS_FE, safeLat, lng);
  const n = unitBetween(o, latLngToScene(shape, RADIUS_FE, safeLat + step, lng));
  const e = unitBetween(o, latLngToScene(shape, RADIUS_FE, safeLat, lng + step));
  const up = shape === "sphere" ? unit(o) : [0, 0, 1];
  return { o, n, e, up: up as ModelPoint };
}

/** Cima de un rayo o base de la vista a pie. */
export function walkBasis(shape: Shape, lat: number, lng: number): TangentBasis {
  const basis = surfaceBasis(shape, lat, lng);
  const ground = latLngToScene(shape, RADIUS_FE, clampLat(lat), lng);
  const up = shape === "sphere" ? unit(ground) : ([0, 0, 1] as ModelPoint);
  return { ...basis, up: up as ModelPoint };
}

/** Punto del suelo a `km` de escena delante de la vista a pie. */
export function walkSpot(shape: Shape, lat: number, lng: number, heading: number, km: number): { lat: number; lng: number } {
  const step = 0.01;
  const origin = latLngToScene(shape, RADIUS_FE, lat, lng);
  const north = length(sub(origin, latLngToScene(shape, RADIUS_FE, lat + step, lng))) / step;
  const east = length(sub(origin, latLngToScene(shape, RADIUS_FE, lat, lng + step))) / step;
  const h = rad(heading);
  const dlat = north > 1e-9 ? (km * Math.cos(h)) / north : 0;
  const dlng = east > 1e-9 ? (km * Math.sin(h)) / east : 0;
  return { lat: clampLat(lat + dlat), lng: wrapLng(lng + dlng) };
}

export interface SampleStar {
  lat: number;
  lng: number;
  hue: number;
  big: boolean;
}

/** Estrellas de muestra: 6 paralelos de 12 estrellas y la polar. */
export function sampleStars(): SampleStar[] {
  const list: SampleStar[] = [];
  for (let row = 0; row < 6; row += 1) {
    const lat = -90 + 30 * row;
    for (let column = 0; column < 12; column += 1) {
      list.push({
        lat: row === 0 ? lat + 5 : lat,
        lng: 30 * column,
        hue: 1 - toRange(lat + 90, 180) / 180,
        big: column % 4 === 0,
      });
    }
  }
  list.push({ lat: 90, lng: 0, hue: 1, big: true });
  return list;
}

/** Curva de Bézier cúbica como polilínea. */
export function bezier(p0: ModelPoint, p1: ModelPoint, p2: ModelPoint, p3: ModelPoint, segments = 16): ModelPoint[] {
  const line: ModelPoint[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const u = 1 - t;
    line.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      u * u * u * p0[2] + 3 * u * u * t * p1[2] + 3 * u * t * t * p2[2] + t * t * t * p3[2],
    ]);
  }
  return line;
}

/**
 * Rayo desde un punto de la Tierra (lat, lng) hasta un cuerpo celeste, en la
 * escena. Vacío si el cuerpo está bajo el horizonte de ese punto.
 */
export function earthRay(
  lat: number,
  lng: number,
  celest: ModelPoint,
  rot: number,
  shape: Shape,
  domeSize: number,
  domeHeight: number,
  radiusSphere: number,
  rayParameter: number,
): ModelPoint[] {
  const target = latLngToScene(shape, RADIUS_FE, lat, lng);
  const local = celestToLocalGlobe(unit(celest), lat, lng, rot);
  const above = localGlobeToGlobalFe(unitScaled(local, radiusSphere), target, lng);
  if (above[2] < 0) return [];
  const ll = coordToLatLng(celest);
  const body = luminaryScenePos(shape, ll, domeCoord(ll.lat, ll.lng, domeSize, domeHeight), rot, domeHeight);
  const reach = length(sub(body, target));
  const control = localGlobeToGlobalFe(unitScaled(local, (reach * rayParameter) / 3), target, lng);
  return bezier(target, control, body, body);
}

export interface EarthRay {
  lat: number;
  lng: number;
  line: ModelPoint[];
}

/** ¿El sol está sobre el horizonte de este punto? (sombra para los rayos de estrella) */
function sunLights(lat: number, lng: number, sunCelest: ModelPoint, rot: number, shape: Shape, radiusSphere: number): boolean {
  const target = latLngToScene(shape, RADIUS_FE, lat, lng);
  const local = celestToLocalGlobe(sunCelest, lat, lng, rot);
  return localGlobeToGlobalFe(unitScaled(local, radiusSphere), target, lng)[2] >= 0;
}

/**
 * Rayos de un cuerpo a la Tierra, en la rejilla de la web: cada 30° de latitud
 * y 15° de longitud (la mitad con `many`). Si `sunCelest` no está vacío, se
 * descartan los puntos que el sol ilumina.
 */
export function earthRays(
  celest: ModelPoint,
  rot: number,
  shape: Shape,
  domeSize: number,
  domeHeight: number,
  radiusSphere: number,
  rayParameter: number,
  many: boolean,
  sunCelest: ModelPoint | null = null,
): EarthRay[] {
  const dLat = many ? 15 : 30;
  const dLong = many ? 7.5 : 15;
  const out: EarthRay[] = [];
  for (let lat = -90; lat < 90 + dLat / 2; lat += dLat) {
    const off = lat <= 89 ? 0.1 : 0;
    for (let lng = 0; lng < 360 - dLong / 2; lng += dLong) {
      const targetLat = lat + off;
      const line = earthRay(targetLat, lng, celest, rot, shape, domeSize, domeHeight, radiusSphere, rayParameter);
      const lit = sunCelest !== null && sunLights(targetLat, lng, sunCelest, rot, shape, radiusSphere);
      if (line.length > 0 && !lit) out.push({ lat: targetLat, lng, line });
      if (lat > 89) break;
    }
  }
  return out;
}

/** Coordenadas celestes de la estrella del observador (la que está en su cenit). */
export function observerStarCelest(lat: number, lng: number): ModelPoint {
  return latLngToCoord(lat, lng, 1);
}

/** Sube las líneas LIFT_KM sobre la superficie: radialmente en la esfera, en z en los planos. */
export function lifted(lines: readonly (readonly ModelPoint[])[], shape: Shape, liftKm = 20): ModelPoint[][] {
  const k = (RADIUS_FE + liftKm) / RADIUS_FE;
  return lines.map((line) =>
    line.map((p) => (shape === "sphere" ? ([p[0] * k, p[1] * k, p[2] * k] as ModelPoint) : ([p[0], p[1], p[2] + liftKm] as ModelPoint))),
  );
}

/** Marca de estrella: tres trazos cruzados en el punto. */
export function starMark(center: ModelPoint, arm: number): ModelPoint[][] {
  const axes: ModelPoint[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  return axes.map((axis) => [add(center, scale(axis, -arm)), add(center, scale(axis, arm))]);
}

/** Cruz de 800 km en el polo `lat` (90 norte, -90 sur), tangente al mundo. */
export function poleMark(shape: Shape, lat: number, arm = 400): ModelPoint[][] {
  const pole = latLngToScene(shape, RADIUS_FE, lat, 0);
  const x: ModelPoint = [1, 0, 0];
  const y: ModelPoint = [0, 1, 0];
  return [
    [add(pole, scale(x, -arm)), add(pole, scale(x, arm))],
    [add(pole, scale(y, -arm)), add(pole, scale(y, arm))],
  ];
}

/** Utilidades exportadas para pruebas y capas. */
export const _util = { add, sub, scale, rad, deg, bodySubPoint };
