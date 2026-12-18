/**
 * eclipse-path.ts — dónde cae el eje de la sombra lunar en un eclipse de Sol.
 *
 * Recta Sol-Luna cortada con la Tierra esférica. Con las series de `solar.ts` el
 * punto tiene un error de unos cientos de km: orienta, no sirve para viajar.
 */

import { AXIAL_TILT, coordToLatLng, RADIUS_EARTH, rotX } from "./astro";
import { simToJd } from "./natal";
import { moonDistanceKm, moonPosition, REAL_SKY, sunLongitude, toTT } from "./solar";
import { type Vec3 } from "./vec3";

const AU_KM = 149_597_870;
const rad = (d: number) => (d * Math.PI) / 180;

const vector = (lon: number, lat: number, length: number): Vec3 => {
  const v = rotX([Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat))], AXIAL_TILT);
  return [v[0] * length, v[1] * length, v[2] * length];
};

/** Punto central de la sombra en ese instante, o `null` si el eje no toca la Tierra. */
export function shadowPoint(dateTime: number): { lat: number; lng: number } | null {
  if (!Number.isFinite(simToJd(dateTime))) return null;
  const jdTT = toTT(dateTime);
  const moon = moonPosition(jdTT);
  const m = vector(moon.lon, moon.lat, moonDistanceKm(jdTT));
  const s = vector(sunLongitude(jdTT), 0, AU_KM);
  const d: Vec3 = [m[0] - s[0], m[1] - s[1], m[2] - s[2]];
  const len = Math.hypot(...d);
  const u: Vec3 = [d[0] / len, d[1] / len, d[2] / len];
  const b = m[0] * u[0] + m[1] * u[1] + m[2] * u[2];
  const disc = b * b - (m[0] ** 2 + m[1] ** 2 + m[2] ** 2 - RADIUS_EARTH ** 2);
  if (disc < 0) return null;
  const k = -b - Math.sqrt(disc);
  const hit = coordToLatLng([m[0] + u[0] * k, m[1] + u[1] * k, m[2] + u[2] * k]);
  const lng = ((((hit.lng - REAL_SKY.earthRot(dateTime)) % 360) + 540) % 360) - 180;
  return { lat: hit.lat, lng };
}

/** La trayectoria de un eclipse cuyo máximo es `time`: un punto cada 4 minutos. */
export function shadowPath(time: number): Array<{ lat: number; lng: number }> {
  const path: Array<{ lat: number; lng: number }> = [];
  for (let minute = -240; minute <= 240; minute += 4) {
    const p = shadowPoint(time + minute / 1440);
    if (p) path.push(p);
  }
  return path;
}
