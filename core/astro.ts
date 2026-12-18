/**
 * astro.ts — astronomía del modelo.
 *
 * Port de `earth-sim-godot/core/astro.gd` (que a su vez viene de
 * `jsgraph/app/fed-wabis/app/app-math.js` y de `FeDomeApp.Update`). Son los
 * valores simplificados del modelo, no efemérides.
 *
 * Vectores: `Vec3` de float64, km, z hacia arriba. Ángulos en grados.
 * Las claves de los diccionarios conservan los nombres de Godot/web
 * (`SunCelestCoord`, `MoonDomeCoord`, …) para comparar contra los golden.
 */

import { latLngToScene, type Shape } from "./world-geometry";
import { type Vec3 } from "./vec3";

/** Día sidéreo, en horas. */
export const SIDERIC_DAY = 23.93447;
export const AXIAL_TILT = 23.44;
/** Días desde DateTime = 0 hasta el equinoccio (20.3. 12:00). */
export const SUN_ANGLE_OFFSET = 78.5;
export const SUN_PERIOD = 365.256363004;
export const MOON_ECLIPTIC = 5.145;
/** Empírico (eclipse solar y TFE). */
export const MOON_ANGLE_OFFSET = 1.38;
export const MOON_PERIOD = 27.217;
export const MOON_PRECESS_PERIOD = -6798.383;
export const MOON_PRECESS_OFFSET = -301.996;
/** Radio del disco y del globo dibujado, en km. */
export const RADIUS_FE = 20015;
/** Radio real de la Tierra, en km; solo para mostrarlo. */
export const RADIUS_EARTH = 6371;
/** Distancias, en km; solo para la fase lunar. */
export const DIST_SUN = 149600000;
export const DIST_MOON = 384000;

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

export function rotX(v: Vec3, angleDeg: number): Vec3 {
  const c = Math.cos(rad(angleDeg));
  const s = Math.sin(rad(angleDeg));
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
}

export function rotY(v: Vec3, angleDeg: number): Vec3 {
  const c = Math.cos(rad(angleDeg));
  const s = Math.sin(rad(angleDeg));
  return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
}

export function rotZ(v: Vec3, angleDeg: number): Vec3 {
  const c = Math.cos(rad(angleDeg));
  const s = Math.sin(rad(angleDeg));
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}

/** Envuelve x a [0, max), como el ToRange de la web (¡no es fposmod!). */
export function toRange(x: number, max: number): number {
  const v = Math.abs(x) % max;
  return x < 0 ? max - v : v;
}

/**
 * Lo que mueve el cielo. Por defecto, el modelo heredado (lo que comparan los
 * golden); la app pone el real con `useSky(REAL_SKY)` de `solar.ts`.
 */
export interface Sky {
  earthRot(dateTime: number): number;
  sunAngle(dateTime: number): number;
  moonAngle(dateTime: number): number;
  moonPrecess(dateTime: number): number;
  moonCelest(angle: number, dateTime: number): Vec3;
}

export const MODEL_SKY: Sky = {
  earthRot: (dateTime) => toRange((360 * (dateTime - SUN_ANGLE_OFFSET) * 24) / SIDERIC_DAY, 360),
  sunAngle: (dateTime) => (360 * (dateTime - SUN_ANGLE_OFFSET)) / SUN_PERIOD,
  moonAngle: (dateTime) => (360 * (dateTime - MOON_ANGLE_OFFSET)) / MOON_PERIOD,
  moonPrecess: (dateTime) => (360 * (dateTime - MOON_PRECESS_OFFSET)) / MOON_PRECESS_PERIOD,
  moonCelest: (angle, dateTime) => moonToCelest([Math.cos(rad(angle)), Math.sin(rad(angle)), 0], dateTime),
};

let sky: Sky = MODEL_SKY;

export function useSky(next: Sky): void {
  sky = next;
}

export function earthRotAngle(dateTime: number): number {
  return sky.earthRot(dateTime);
}

export function sunAngle(dateTime: number): number {
  return sky.sunAngle(dateTime);
}

export function moonAngle(dateTime: number): number {
  return sky.moonAngle(dateTime);
}

export function moonPrecessAngle(dateTime: number): number {
  return sky.moonPrecess(dateTime);
}

/** Lleva un vector de la órbita lunar a coordenadas celestes. */
export function moonToCelest(v: Vec3, dateTime: number): Vec3 {
  return rotX(rotZ(rotX(v, MOON_ECLIPTIC), moonPrecessAngle(dateTime)), AXIAL_TILT);
}

/** Dirección celeste del sol para un ángulo sobre la eclíptica. */
export function sunCelest(angle: number): Vec3 {
  return rotX([Math.cos(rad(angle)), Math.sin(rad(angle)), 0], AXIAL_TILT);
}

/** Dirección celeste de la luna para un ángulo sobre su órbita. */
export function moonCelest(angle: number, dateTime: number): Vec3 {
  return sky.moonCelest(angle, dateTime);
}

/** {lat, lng} en grados a vector de la longitud dada (inversa de coordToLatLng). */
export function latLngToCoord(lat: number, lng: number, length: number): Vec3 {
  const a = length * Math.cos(rad(lat));
  return [a * Math.cos(rad(lng)), a * Math.sin(rad(lng)), length * Math.sin(rad(lat))];
}

/** Vector a {lat, lng} en grados. Vertical exacta: lng = 0. */
export function coordToLatLng(c: Vec3): { lat: number; lng: number } {
  const lxy = Math.sqrt(c[0] * c[0] + c[1] * c[1]);
  if (lxy === 0) return { lat: c[2] >= 0 ? 90 : -90, lng: 0 };
  const l = Math.sqrt(lxy * lxy + c[2] * c[2]);
  const lng = deg(Math.acos(clamp(c[0] / lxy, -1, 1)));
  return { lat: 90 - deg(Math.acos(clamp(c[2] / l, -1, 1))), lng: c[1] < 0 ? -lng : lng };
}

/** Celeste a globo local del observador (x = cenit, y = este, z = norte). */
export function celestToLocalGlobe(v: Vec3, obsLat: number, obsLng: number, rot: number): Vec3 {
  return rotY(rotZ(v, -obsLng - rot), obsLat);
}

/** Matriz por filas del paso globo celeste a globo local del observador. */
export function localGlobeMatrix(obsLat: number, obsLng: number, rot: number): number[] {
  const a = rad(-obsLng - rot);
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const b = rad(obsLat);
  const cb = Math.cos(b);
  const sb = Math.sin(b);
  // rot_y(obsLat) * rot_z(-obsLng - rot)
  return [cb * ca, -cb * sa, sb, sa, ca, 0, -sb * ca, sb * sa, cb];
}

/** Aplica una matriz por filas a un vector. */
export function matApply(m: readonly number[], v: Vec3): Vec3 {
  const g = (i: number) => m[i] ?? 0;
  return [
    g(0) * v[0] + g(1) * v[1] + g(2) * v[2],
    g(3) * v[0] + g(4) * v[1] + g(5) * v[2],
    g(6) * v[0] + g(7) * v[1] + g(8) * v[2],
  ];
}

/** Globo local a {azimuth, elevation} en grados. Cuerpo en el cenit: azimuth = 0. */
export function localGlobeToAngles(v: Vec3): { azimuth: number; elevation: number } {
  const lyz = Math.sqrt(v[1] * v[1] + v[2] * v[2]);
  const l = Math.sqrt(v[0] * v[0] + lyz * lyz);
  let az = 0;
  if (lyz > 0) {
    az = deg(Math.acos(clamp(v[2] / lyz, -1, 1)));
    if (v[1] < 0) az = 360 - az;
  }
  return { azimuth: az, elevation: 90 - deg(Math.acos(clamp(v[0] / l, -1, 1))) };
}

/** Globo local a escena, pasando por el marco FE local del observador. */
export function localGlobeToGlobalFe(v: Vec3, obsScene: Vec3, obsLng: number): Vec3 {
  const p = rotZ([-v[2], v[1], v[0]], obsLng);
  return [p[0] + obsScene[0], p[1] + obsScene[1], p[2] + obsScene[2]];
}

/** Posición sobre el domo (antes de girar con la Tierra). */
export function domeCoord(lat: number, lng: number, domeSize: number, domeHeight: number): Vec3 {
  const domeRadius = domeSize * RADIUS_FE;
  const radial = (RADIUS_FE * (90 - lat)) / 180;
  const z = (Math.sqrt(Math.max(domeRadius * domeRadius - radial * radial, 0)) * domeHeight) / domeRadius;
  return [radial * Math.cos(rad(lng)), radial * Math.sin(rad(lng)), z];
}

/** Punto geográfico bajo el cuerpo (longitud celeste deshecha la rotación terrestre). */
export function bodySubPoint(celestLL: { lat: number; lng: number }, rot: number): { lat: number; lng: number } {
  const lng = (((celestLL.lng - rot + 180) % 360) + 360) % 360 - 180;
  return { lat: celestLL.lat, lng };
}

/**
 * Posición del cuerpo en la escena según la forma del mundo: en el disco va
 * sobre el domo, en el rectángulo pasa recta a la altura del domo y en la
 * esfera orbita.
 */
export function luminaryScenePos(
  forma: Shape,
  celestLL: { lat: number; lng: number },
  dome: Vec3,
  rot: number,
  domeHeight: number,
): Vec3 {
  if (forma === "disc") return rotZ(dome, -rot);
  const sub = bodySubPoint(celestLL, rot);
  const p = latLngToScene(forma, RADIUS_FE, sub.lat, sub.lng);
  if (forma === "rect") return [p[0], p[1], domeHeight];
  const k = (RADIUS_FE + domeHeight) / RADIUS_FE;
  return [p[0] * k, p[1] * k, p[2] * k];
}

export interface Derived {
  EarthRotAngle: number;
  MoonPrecessAngle: number;
  ObserverFeCoord: Vec3;
  MoonNorthCelestCoord: Vec3;
  [key: string]: number | Vec3 | { lat: number; lng: number } | { azimuth: number; elevation: number };
}

/**
 * Todo lo derivado de un instante y un observador. Las claves llevan los
 * nombres de FeDomeApp para compararlas directamente con los snapshots web.
 */
export function compute(
  dateTime: number,
  obsLat: number,
  obsLng: number,
  forma: Shape,
  domeSize: number,
  domeHeight: number,
  radiusSphere: number,
): Derived {
  const rot = earthRotAngle(dateTime);
  const obs = latLngToScene(forma, RADIUS_FE, obsLat, obsLng);
  const d: Derived = {
    EarthRotAngle: rot,
    MoonPrecessAngle: moonPrecessAngle(dateTime),
    ObserverFeCoord: obs,
    MoonNorthCelestCoord: moonToCelest([0, 0, 1], dateTime),
  };

  for (const body of ["Sun", "Moon"] as const) {
    const isSun = body === "Sun";
    const ang = isSun ? sunAngle(dateTime) : moonAngle(dateTime);
    const celest = isSun ? sunCelest(ang) : moonCelest(ang, dateTime);
    const ll = coordToLatLng(celest);
    const local = celestToLocalGlobe(celest, obsLat, obsLng, rot);
    const dome = domeCoord(ll.lat, ll.lng, domeSize, domeHeight);
    const onSphere: Vec3 = [local[0] * radiusSphere, local[1] * radiusSphere, local[2] * radiusSphere];

    d[`${body}CelestAngle`] = ang;
    d[`${body}CelestCoord`] = celest;
    d[`${body}CelestLatLong`] = ll;
    d[`${body}DomeCoord`] = dome;
    d[`${body}LocalGlobeCoord`] = local;
    d[`${body}AnglesGlobe`] = localGlobeToAngles(local);
    d[`${body}FeCelestSphereCoord`] = localGlobeToGlobalFe(onSphere, obs, obsLng);
    d[`${body}SubPoint`] = bodySubPoint(ll, rot);
    d[`${body}ScenePos`] = luminaryScenePos(forma, ll, dome, rot, domeHeight);
  }

  return d;
}

/**
 * Fase de la luna y su orientación aparente para el observador. Cálculo
 * puramente heliocéntrico/globo, como en la web.
 *
 * - `phase`: ángulo sol-luna-Tierra en radianes (0 = llena, π = nueva).
 * - `illuminated`: 1 − phase/π, el porcentaje que enseña la web.
 * - `rotation`: giro en grados del terminador con la cámara vertical.
 */
export function moonPhase(
  dateTime: number,
  obsLat: number,
  obsLng: number,
): { phase: number; illuminated: number; rotation: number } {
  const rot = earthRotAngle(dateTime);
  const moon = moonCelest(moonAngle(dateTime), dateTime);
  const sun = sunCelest(sunAngle(dateTime));
  const toGlobe: Vec3 = [-moon[0], -moon[1], -moon[2]];
  const toSun = unit([
    sun[0] * DIST_SUN - moon[0] * DIST_MOON,
    sun[1] * DIST_SUN - moon[1] * DIST_MOON,
    sun[2] * DIST_SUN - moon[2] * DIST_MOON,
  ]);
  const phase = Math.acos(clamp(dot(toSun, toGlobe), -1, 1));
  const shadowUp = celestToLocalGlobe(unit(cross(toSun, toGlobe)), obsLat, obsLng, rot);
  const globeToMoon = celestToLocalGlobe(moon, obsLat, obsLng, rot);
  const camRight = unit(cross(globeToMoon, [1, 0, 0]));
  const camUp = cross(camRight, globeToMoon);
  const rotation = deg(Math.acos(clamp(dot(camUp, shadowUp), -1, 1)));
  return {
    phase,
    illuminated: 1 - phase / Math.PI,
    rotation: dot(shadowUp, camRight) > 0 ? -rotation : rotation,
  };
}

/**
 * Fracción del disco lunar iluminada a partir de las direcciones al sol y a la
 * luna desde el observador: (1 − sol·luna)/2. Es la geometría que dibuja el
 * disco en el cielo, así que la luz de la luna en el suelo y su forma coinciden.
 */
export function moonLitFraction(toMoon: Vec3, toSun: Vec3): number {
  return clamp((1 - dot(unit(toMoon), unit(toSun))) * 0.5, 0, 1);
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Vector unitario; el vector nulo se sustituye por +z. */
export function unit(v: Vec3): Vec3 {
  const l = Math.sqrt(dot(v, v));
  return l === 0 ? [0, 0, 1] : [v[0] / l, v[1] / l, v[2] / l];
}

/** Vector escalado a la longitud dada. */
export function unitScaled(v: Vec3, length: number): Vec3 {
  return [v[0] * length, v[1] * length, v[2] * length];
}
