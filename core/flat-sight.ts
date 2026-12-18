/**
 * flat-sight.ts — dónde se vería el Sol en el disco si la luz fuera recta: la
 * línea del observador a su posición en el domo. Comparado con lo que se ve
 * (el globo), enseña por qué el modelo plano necesita curvar los rayos.
 */

import { domeCoord, RADIUS_FE, rotZ } from "./astro";
import { latLngToScene } from "./world-geometry";

export function straightSight(
  celest: { lat: number; lng: number },
  rot: number,
  obsLat: number,
  obsLng: number,
  domeSize: number,
  domeHeight: number,
): { azimuth: number; elevation: number } {
  const sun = rotZ(domeCoord(celest.lat, celest.lng, domeSize, domeHeight), -rot);
  const obs = latLngToScene("disc", RADIUS_FE, obsLat, obsLng);
  const local = rotZ([sun[0] - obs[0], sun[1] - obs[1], sun[2]], -obsLng);
  // En el marco del meridiano del observador, el norte mira al centro (−x) y el este es +y.
  const [north, east, up] = [-local[0], local[1], local[2]];
  const deg = 180 / Math.PI;
  return {
    azimuth: (Math.atan2(east, north) * deg + 360) % 360,
    elevation: Math.atan2(up, Math.hypot(north, east)) * deg,
  };
}
