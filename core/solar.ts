/**
 * solar.ts — cielo real: Sol, Luna y rotación terrestre para un instante UTC.
 *
 * El modelo heredado (`astro.ts`) usa un Sol medio, que pasa por Greenwich a las
 * 12:00 casi todo el año. El Sol real adelanta o atrasa hasta 16 min (ecuación
 * del tiempo): el 22.9.2028 cruza el meridiano 0° hacia las 11:52:35 UTC.
 *
 * Son las series de Meeus (cap. 25 y 47, recortadas) con ΔT, sin descargar nada.
 * `tests/solar.test.ts` las compara con las efemérides JPL en los años de `YEARS`.
 */

import deltaT from "../data/delta_t.json";
import { AXIAL_TILT, coordToLatLng, rotX, type Sky } from "./astro";
import { deltaTFromTable } from "./ephemeris";
import { gast, nutation, simToJd } from "./natal";
import { lunation, newMoon } from "./timeline";
import { type Vec3 } from "./vec3";

/** Años comprobados contra JPL: cerca de un 70 % antes de hoy y un 30 % después. */
export const YEARS = { first: 1850, last: 2100 } as const;

const J2000 = 2451545.0;
const J1900 = 2415020.0;
const MOON_INCLINATION = 5.145;

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const wrap = (x: number) => ((x % 360) + 360) % 360;
const sin = (d: number) => Math.sin(rad(d));
const cos = (d: number) => Math.cos(rad(d));

const deltaTDays = (jdUT: number) => deltaTFromTable(deltaT, jdUT);
export const toTT = (dateTime: number) => simToJd(dateTime) + deltaTDays(simToJd(dateTime));

/** Longitud eclíptica aparente del Sol, grados. */
export function sunLongitude(jdTT: number): number {
  const t = (jdTT - J2000) / 36525;
  const mean = 280.46646 + 36000.76983 * t + 0.0003032 * t * t;
  const m = 357.52911 + 35999.05029 * t - 0.0001537 * t * t;
  const center =
    (1.914602 - 0.004817 * t - 0.000014 * t * t) * sin(m) +
    (0.019993 - 0.000101 * t) * sin(2 * m) +
    0.000289 * sin(3 * m);
  // Perturbaciones de Venus, Júpiter y la Luna (argumentos desde 1900).
  const u = (jdTT - J1900) / 36525;
  const planets =
    0.00134 * cos(153.23 + 22518.7541 * u) +
    0.00154 * cos(216.57 + 45037.5082 * u) +
    0.002 * cos(312.69 + 32964.3577 * u) +
    0.00179 * sin(350.74 + 445267.1142 * u - 0.00144 * u * u) +
    0.00178 * sin(231.19 + 20.2 * u);
  return wrap(mean + center + planets - 0.005694 + nutation(jdTT)[0]);
}

/* [D, M, M', F, coeficiente en millonésimas de grado] — Meeus, tablas 47.A y B. */
type Term = readonly [number, number, number, number, number];
const MOON_LON: readonly Term[] = [
  [0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618],
  [0, 1, 0, 0, -185116], [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793], [2, -1, -1, 0, 57066],
  [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758], [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720],
  [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327], [0, 0, 1, 2, -12528], [0, 0, 1, -2, 10980],
  [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548], [2, 1, -1, 0, -7888],
  [2, 1, 0, 0, -6766], [1, 0, -1, 0, -5163], [1, 1, 0, 0, 4987], [2, -1, 1, 0, 4036],
  [2, 0, 2, 0, 3994], [4, 0, 0, 0, 3861], [2, 0, -3, 0, 3665],
];
const MOON_LAT: readonly Term[] = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
];

/** Posición eclíptica aparente de la Luna, grados. */
export function moonPosition(jdTT: number): { lon: number; lat: number } {
  const t = (jdTT - J2000) / 36525;
  const mean = 218.3164477 + 481267.88123421 * t - 0.0015786 * t * t;
  const d = 297.8501921 + 445267.1114034 * t - 0.0018819 * t * t;
  const m = 357.5291092 + 35999.0502909 * t - 0.0001536 * t * t;
  const mp = 134.9633964 + 477198.8675055 * t + 0.0087414 * t * t;
  const f = 93.272095 + 483202.0175233 * t - 0.0036539 * t * t;
  const e = 1 - 0.002516 * t;
  const sum = (terms: readonly Term[]) =>
    terms.reduce((acc, [a, b, c, g, k]) => acc + k * (b === 0 ? 1 : e) * sin(a * d + b * m + c * mp + g * f), 0) / 1e6;
  return { lon: wrap(mean + sum(MOON_LON) + nutation(jdTT)[0]), lat: sum(MOON_LAT) };
}

/** Longitud media del nodo ascendente lunar, grados. */
function moonNode(jdTT: number): number {
  return wrap(125.0445479 - 1934.1362891 * ((jdTT - J2000) / 36525));
}

const ecliptic = (lon: number, lat: number): Vec3 =>
  rotX([cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)], AXIAL_TILT);

export const REAL_SKY: Sky = {
  earthRot: (dateTime) => gast(simToJd(dateTime), deltaTDays),
  sunAngle: (dateTime) => sunLongitude(toTT(dateTime)),
  moonAngle: (dateTime) => moonPosition(toTT(dateTime)).lon,
  moonPrecess: (dateTime) => moonNode(toTT(dateTime)),
  // Sobre la órbita inclinada, corregida para que pase justo por la Luna de ese instante.
  moonCelest: (angle, dateTime) => {
    const jdTT = toTT(dateTime);
    const node = moonNode(jdTT);
    const moon = moonPosition(jdTT);
    const onOrbit = (lon: number) => deg(Math.atan(Math.tan(rad(MOON_INCLINATION)) * sin(lon - node)));
    return ecliptic(angle, onOrbit(angle) + moon.lat - onOrbit(moon.lon));
  },
};

/** Instante en que el Sol cruza el meridiano 0° el día UTC de `dateTime`. */
export function greenwichNoon(dateTime: number): number {
  let t = Math.floor(dateTime) + 0.5;
  for (let i = 0; i < 3; i += 1) {
    const sun = coordToLatLng(ecliptic(REAL_SKY.sunAngle(t), 0));
    const lng = ((((sun.lng - REAL_SKY.earthRot(t)) % 360) + 540) % 360) - 180;
    t += lng / 360;
  }
  return t;
}

export interface Eclipse {
  kind: "solar" | "lunar";
  time: number;
}

/** Instante en que la Luna está a `elongation` grados del Sol, partiendo de una estimación. */
function syzygy(estimate: number, elongation: number): number {
  let t = estimate;
  for (let i = 0; i < 4; i += 1) {
    const jdTT = toTT(t);
    const off = wrap(moonPosition(jdTT).lon - sunLongitude(jdTT) - elongation + 180) - 180;
    t -= off / 12.1908; // grados que la Luna le gana al Sol cada día
  }
  return t;
}

/** Paralaje horizontal de la Luna, grados (serie corta del Astronomical Almanac). */
function moonParallax(jdTT: number): number {
  const t = (jdTT - J2000) / 36525;
  const d = 297.8501921 + 445267.1114034 * t;
  const mp = 134.9633964 + 477198.8675055 * t;
  return 0.9508 + 0.0518 * cos(mp) + 0.0095 * cos(2 * d - mp) + 0.0078 * cos(2 * d) + 0.0028 * cos(2 * mp);
}

/** Distancia del centro de la Tierra al de la Luna, km. */
export function moonDistanceKm(jdTT: number): number {
  return 6378.14 / sin(moonParallax(jdTT));
}

/** ¿Alcanza la sombra? Depende de la latitud de la Luna y de lo lejos que esté (su paralaje). */
function eclipses(kind: Eclipse["kind"], time: number): boolean {
  const jdTT = toTT(time);
  const parallax = moonParallax(jdTT);
  // Distancia mínima entre centros, en grados, con la órbita inclinada unos 5,7° sobre la sombra.
  const miss = Math.abs(moonPosition(jdTT).lat) * cos(5.7);
  const moonRadius = 0.2725 * parallax;
  // Solar: la penumbra toca la Tierra. Lunar: la Luna toca la umbra (los penumbrales no cuentan).
  const reach =
    kind === "solar" ? parallax + moonRadius + 0.2666 : 1.02 * (parallax + 0.0024 - 0.2666) + moonRadius;
  return miss < reach;
}

/** El primer eclipse posterior a `dateTime`, visible desde algún punto de la Tierra. */
export function nextEclipse(dateTime: number): Eclipse | null {
  const first = lunation(dateTime);
  // Nunca pasan más de unos meses sin eclipse: 14 lunaciones sobran.
  for (let k = first; k < first + 14; k += 1) {
    for (const [kind, estimate, elongation] of [
      ["solar", newMoon(k), 0],
      ["lunar", newMoon(k) + 14.765, 180],
    ] as const) {
      const time = syzygy(estimate, elongation);
      if (time <= dateTime + 1 / 24) continue;
      if (eclipses(kind, time)) return { kind, time };
    }
  }
  return null;
}
