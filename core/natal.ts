/**
 * natal.ts — carta natal tropical: tiempo sidéreo, oblicuidad, AC/MC, casas
 * Placidus (iguales desde el AC por encima del círculo polar), aspectos,
 * estrellas fijas y recuento de elementos × modalidades.
 *
 * Port de `earth-sim-godot/core/chart.gd`, `fixed_stars.gd` y `birth_time.gd`.
 * Puro: grados, longitudes este positivas, y las efemérides entran como dato.
 */

import { type Efemerides, type Posicion } from "./efemerides";

export const BODIES = [
  "sun",
  "moon",
  "mercury",
  "venus",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto",
  "chiron",
  "node",
] as const;

export const ASPECTOS: Record<string, number> = { conj: 0, opp: 180, tri: 120, sq: 90, sext: 60 };
const ORBE_MAYOR = 8;
const ORBE_SEXTIL = 6;
const ORBE_LUMINARIA = 2;
export const ELEMENTOS = ["fire", "earth", "air", "water"] as const;
export const MODALIDADES = ["cardinal", "fixed", "mutable"] as const;
const CUERPOS_ELEMENTO: readonly string[] = [
  "sun",
  "moon",
  "mercury",
  "venus",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto",
];
const J2000 = 2451545.0;
const PLACIDUS_MAX_ITER = 50;
const PLACIDUS_TOL = 1e-7;
const ORBE_ESTRELLA = 1;
/** JD UT del 1.1.2017 0h UT (fecha cero de la simulación). */
export const SIM_EPOCH_JD = 2457754.5;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);
const posMod = (a: number, b: number) => ((a % b) + b) % b;

/** Nutación IAU 1980 (Meeus 22.A): [D, M, M', F, Ω, ψ, ψ·T, ε, ε·T], en 0,0001″. */
const NUTACION: ReadonlyArray<readonly [number, number, number, number, number, number, number, number, number]> = [
  [0, 0, 0, 0, 1, -171996, -174.2, 92025, 8.9],
  [-2, 0, 0, 2, 2, -13187, -1.6, 5736, -3.1],
  [0, 0, 0, 2, 2, -2274, -0.2, 977, -0.5],
  [0, 0, 0, 0, 2, 2062, 0.2, -895, 0.5],
  [0, 1, 0, 0, 0, 1426, -3.4, 54, -0.1],
  [0, 0, 1, 0, 0, 712, 0.1, -7, 0.0],
  [-2, 1, 0, 2, 2, -517, 1.2, 224, -0.6],
  [0, 0, 0, 2, 1, -386, -0.4, 200, 0.0],
  [0, 0, 1, 2, 2, -301, 0.0, 129, -0.1],
  [-2, -1, 0, 2, 2, 217, -0.5, -95, 0.3],
  [-2, 0, 1, 0, 0, -158, 0.0, 0, 0.0],
  [-2, 0, 0, 2, 1, 129, 0.1, -70, 0.0],
  [0, 0, -1, 2, 2, 123, 0.0, -53, 0.0],
  [2, 0, 0, 0, 0, 63, 0.0, 0, 0.0],
  [0, 0, 1, 0, 1, 63, 0.1, -33, 0.0],
  [2, 0, -1, 2, 2, -59, 0.0, 26, 0.0],
  [0, 0, -1, 0, 1, -58, -0.1, 32, 0.0],
  [0, 0, 1, 2, 1, -51, 0.0, 27, 0.0],
  [-2, 0, 2, 0, 0, 48, 0.0, 0, 0.0],
  [0, 0, -2, 2, 1, 46, 0.0, -24, 0.0],
  [2, 0, 0, 2, 2, -38, 0.0, 16, 0.0],
  [0, 0, 2, 2, 2, -31, 0.0, 13, 0.0],
  [0, 0, 2, 0, 0, 29, 0.0, 0, 0.0],
  [-2, 0, 1, 2, 2, 29, 0.0, -12, 0.0],
  [0, 0, 0, 2, 0, 26, 0.0, 0, 0.0],
  [-2, 0, 0, 2, 0, -22, 0.0, 0, 0.0],
  [0, 0, -1, 2, 1, 21, 0.0, -10, 0.0],
  [0, 2, 0, 0, 0, 17, -0.1, 0, 0.0],
  [2, 0, -1, 0, 1, 16, 0.0, -8, 0.0],
  [-2, 2, 0, 2, 2, -16, 0.1, 7, 0.0],
  [0, 1, 0, 0, 1, -15, 0.0, 9, 0.0],
  [-2, 0, 1, 0, 1, -13, 0.0, 7, 0.0],
  [0, -1, 0, 0, 1, -12, 0.0, 6, 0.0],
  [0, 0, 2, -2, 0, 11, 0.0, 0, 0.0],
  [2, 0, -1, 2, 1, -10, 0.0, 5, 0.0],
];

/** [Δψ, Δε] en grados para un instante TT (Meeus cap. 22). */
export function nutacion(jdTT: number): [number, number] {
  const t = (jdTT - J2000) / 36525;
  const t2 = t * t;
  const t3 = t2 * t;
  const d = 297.85036 + 445267.11148 * t - 0.0019142 * t2 + t3 / 189474;
  const m = 357.52772 + 35999.05034 * t - 0.0001603 * t2 - t3 / 300000;
  const mp = 134.96298 + 477198.867398 * t + 0.0086972 * t2 + t3 / 56250;
  const f = 93.27191 + 483202.017538 * t - 0.0036825 * t2 + t3 / 327270;
  const om = 125.04452 - 1934.136261 * t + 0.0020708 * t2 + t3 / 450000;
  let dpsi = 0;
  let deps = 0;
  for (const r of NUTACION) {
    const arg = rad(r[0] * d + r[1] * m + r[2] * mp + r[3] * f + r[4] * om);
    dpsi += (r[5] + r[6] * t) * Math.sin(arg);
    deps += (r[7] + r[8] * t) * Math.cos(arg);
  }
  return [dpsi / 1e4 / 3600, deps / 1e4 / 3600];
}

/** Oblicuidad verdadera: media IAU (Meeus 22.2) + nutación en oblicuidad. */
export function oblicuidad(jdTT: number): number {
  const t = (jdTT - J2000) / 36525;
  const eps0 = 23 + 26 / 60 + (21.448 - 46.815 * t - 0.00059 * t * t + 0.001813 * t * t * t) / 3600;
  return eps0 + nutacion(jdTT)[1];
}

/** Tiempo sidéreo aparente de Greenwich, grados (Meeus 12.4 + ecuación de los equinoccios). */
export function gast(jdUT: number, deltaTDays: (jd: number) => number): number {
  const t = (jdUT - J2000) / 36525;
  const gmst = 280.46061837 + 360.98564736629 * (jdUT - J2000) + 0.000387933 * t * t - (t * t * t) / 38710000;
  const jdTT = jdUT + deltaTDays(jdUT);
  const eq = nutacion(jdTT)[0] * Math.cos(rad(oblicuidad(jdTT)));
  return posMod(gmst + eq, 360);
}

export interface PosicionCarta extends Partial<Posicion> {
  lon: number;
}

export interface CuerpoCarta {
  lon: number;
  lat: number;
  speed: number;
  retrograde: boolean;
  sign: number;
  deg_in_sign: number;
  house: number;
}

export interface Carta {
  bodies: Record<string, CuerpoCarta>;
  asc: number | null;
  mc: number | null;
  cusps: number[];
  houses_fallback: boolean;
  aspects: Array<{ a: string; b: string; kind: string; orb: number }>;
  elements: Record<string, Record<string, string[]>>;
  has_time: boolean;
  fixed_stars: Array<{ star: string; body: string; orb: number }>;
  eps: number;
  jd_tt: number;
  lat: number;
  lon: number;
}

/** Carta a partir de posiciones ya calculadas. Sin hora: asc y mc son null y no hay casas. */
export function construirCarta(
  posiciones: Record<string, PosicionCarta | number>,
  gastDeg: number,
  epsDeg: number,
  lat: number,
  lon: number,
  hasTime: boolean,
  estrellas: EstrellaFija[] = [],
): Carta {
  let asc: number | null = null;
  let mc: number | null = null;
  let cusps: number[] = [];
  let fallback = false;

  if (hasTime) {
    const ramc = posMod(gastDeg + lon, 360);
    const r = rad(ramc);
    const e = rad(epsDeg);
    asc = posMod(deg(Math.atan2(Math.cos(r), -(Math.sin(r) * Math.cos(e) + Math.tan(rad(lat)) * Math.sin(e)))), 360);
    mc = posMod(deg(Math.atan2(Math.sin(r), Math.cos(r) * Math.cos(e))), 360);
    cusps = placidus(ramc, epsDeg, lat, asc, mc);
    if (cusps.length === 0) {
      fallback = true;
      for (let i = 0; i < 12; i += 1) cusps.push(posMod(asc + 30 * i, 360));
    }
  }

  const ids: string[] = [];
  for (const id of BODIES) if (id in posiciones) ids.push(id);
  for (const id of Object.keys(posiciones)) {
    if (!id.startsWith("_") && !ids.includes(id)) ids.push(id);
  }

  const bodies: Record<string, CuerpoCarta> = {};
  for (const id of ids) {
    const crudo = posiciones[id];
    const p = (typeof crudo === "number" ? { lon: crudo } : crudo) as PosicionCarta;
    const l = posMod(Number(p.lon), 360);
    const sign = Math.min(Math.floor(l / 30), 11);
    bodies[id] = {
      lon: l,
      lat: Number(p.lat ?? 0),
      speed: Number(p.speed ?? 0),
      retrograde: Boolean(p.retrograde ?? false),
      sign,
      deg_in_sign: l - 30 * sign,
      house: casaDe(l, cusps),
    };
  }

  const elements: Record<string, Record<string, string[]>> = {};
  for (const el of ELEMENTOS) {
    elements[el] = {};
    for (const mo of MODALIDADES) elements[el]![mo] = [];
  }
  for (const id of ids) {
    if (CUERPOS_ELEMENTO.includes(id)) anadirElemento(elements, id, bodies[id]!.lon);
  }
  if (hasTime && asc !== null && mc !== null) {
    anadirElemento(elements, "asc", asc);
    anadirElemento(elements, "mc", mc);
  }

  const jdTT = Number(posiciones._jd_tt ?? Number.NaN);

  return {
    bodies,
    asc,
    mc,
    cusps,
    houses_fallback: fallback,
    aspects: aspectos(ids, bodies),
    elements,
    has_time: hasTime,
    fixed_stars: jdTT === jdTT ? conjuncionesEstrellas(bodies, jdTT, epsDeg, estrellas) : [],
    eps: epsDeg,
    jd_tt: jdTT,
    lat,
    lon,
  };
}

export interface EstrellaFija {
  hr?: number;
  name: string;
  ra: number;
  dec: number;
  pm_ra: number;
  pm_dec: number;
  mag?: number;
}

/** Conjunciones en longitud (orbe ≤ 1°) entre los cuerpos y las estrellas con nombre. */
export function conjuncionesEstrellas(
  bodies: Record<string, { lon: number }>,
  jdTT: number,
  epsDeg: number,
  estrellas: EstrellaFija[],
): Array<{ star: string; body: string; orb: number }> {
  const salida: Array<{ star: string; body: string; orb: number }> = [];
  if (jdTT !== jdTT) return salida;
  for (const estrella of estrellas) {
    if (!estrella.name) continue;
    const lonEstrella = eclipticaDeFecha(estrella, jdTT, epsDeg).lon;
    for (const id of Object.keys(bodies)) {
      const orbe = Math.abs(posMod(bodies[id]!.lon - lonEstrella + 180, 360) - 180);
      if (orbe <= ORBE_ESTRELLA) salida.push({ star: estrella.name, body: id, orb: orbe });
    }
  }
  return salida;
}

/** {ra, dec} medios del equinoccio de la fecha: movimiento propio + precesión (Meeus 21). */
export function ecuatorialDeFecha(estrella: EstrellaFija, jdTT: number): { ra: number; dec: number } {
  const t = (jdTT - J2000) / 36525;
  const anios = (jdTT - J2000) / 365.25;
  const dec0 = estrella.dec + (estrella.pm_dec * anios) / 3600;
  const ra0 = estrella.ra + (estrella.pm_ra * anios) / 3600 / Math.cos(rad(estrella.dec));
  const zeta = rad((2306.2181 * t + 0.30188 * t * t + 0.017998 * t * t * t) / 3600);
  const z = rad((2306.2181 * t + 1.09468 * t * t + 0.018203 * t * t * t) / 3600);
  const theta = rad((2004.3109 * t - 0.42665 * t * t - 0.041833 * t * t * t) / 3600);
  const a0 = rad(ra0);
  const d0 = rad(dec0);
  const a = Math.cos(d0) * Math.sin(a0 + zeta);
  const b = Math.cos(theta) * Math.cos(d0) * Math.cos(a0 + zeta) - Math.sin(theta) * Math.sin(d0);
  const c = Math.sin(theta) * Math.cos(d0) * Math.cos(a0 + zeta) + Math.cos(theta) * Math.sin(d0);
  return { ra: posMod(deg(Math.atan2(a, b) + z), 360), dec: deg(Math.asin(clamp(c, -1, 1))) };
}

/** {lon, lat} eclípticas de la fecha para la oblicuidad dada. */
export function eclipticaDeFecha(estrella: EstrellaFija, jdTT: number, epsDeg: number): { lon: number; lat: number } {
  const eq = ecuatorialDeFecha(estrella, jdTT);
  const a = rad(eq.ra);
  const d = rad(eq.dec);
  const e = rad(epsDeg);
  const lon = Math.atan2(Math.sin(a) * Math.cos(e) + Math.tan(d) * Math.sin(e), Math.cos(a));
  const lat = Math.asin(clamp(Math.sin(d) * Math.cos(e) - Math.cos(d) * Math.sin(e) * Math.sin(a), -1, 1));
  return { lon: posMod(deg(lon), 360), lat: deg(lat) };
}

/** Carta de un instante: posiciones (TT = UT + ΔT), GAST y ε. */
export function cartaDelMomento(
  jdUT: number,
  lat: number,
  lon: number,
  hasTime: boolean,
  efemerides: Efemerides,
  estrellas: EstrellaFija[] = [],
): Carta {
  const dia0 = Math.floor(jdUT + 0.5) - 0.5;
  const jd = hasTime ? jdUT : dia0 + 0.5;
  const jdTT = jd + efemerides.deltaTDays(jd);
  const posiciones: Record<string, PosicionCarta | number> = { _jd_tt: jdTT };
  for (const id of BODIES) {
    const p = efemerides.position(id, jdTT);
    if (p) posiciones[id] = p;
  }
  const carta = construirCarta(posiciones, gast(jd, (x) => efemerides.deltaTDays(x)), oblicuidad(jdTT), lat, lon, hasTime, estrellas);
  if (!hasTime) {
    const m0 = efemerides.position("moon", dia0 + efemerides.deltaTDays(dia0));
    const m1 = efemerides.position("moon", dia0 + 1 + efemerides.deltaTDays(dia0 + 1));
    (carta as Carta & { moon_range?: Array<number | null> }).moon_range = [m0?.lon ?? null, m1?.lon ?? null];
  }
  return carta;
}

/** Cúspides Placidus 1..12, o [] si no hay semiarco o no converge. */
export function placidus(ramc: number, eps: number, lat: number, asc: number, mc: number): number[] {
  if (Math.abs(lat) + eps >= 90) return [];
  const c11 = cuspidePlacidus(ramc, eps, lat, 1 / 3, true);
  const c12 = cuspidePlacidus(ramc, eps, lat, 2 / 3, true);
  const c2 = cuspidePlacidus(ramc, eps, lat, 2 / 3, false);
  const c3 = cuspidePlacidus(ramc, eps, lat, 1 / 3, false);
  if ([c11, c12, c2, c3].some((c) => Number.isNaN(c))) return [];

  const mitad = [asc, c2, c3, posMod(mc + 180, 360), posMod(c11 + 180, 360), posMod(c12 + 180, 360)];
  const salida = [...mitad];
  for (const c of mitad) salida.push(posMod(c + 180, 360));
  return salida;
}

function cuspidePlacidus(ramc: number, eps: number, lat: number, f: number, above: boolean): number {
  const e = rad(eps);
  const tphi = Math.tan(rad(lat));
  let lam = eclDeRa(ramc + (above ? f * 90 : 180 - f * 90), e);
  for (let i = 0; i < PLACIDUS_MAX_ITER; i += 1) {
    const x = -tphi * Math.tan(Math.asin(Math.sin(e) * Math.sin(rad(lam))));
    if (Math.abs(x) > 1) return Number.NaN;
    const dsa = deg(Math.acos(x));
    const ra = ramc + (above ? f * dsa : 180 - f * (180 - dsa));
    const nl = eclDeRa(ra, e);
    const diff = Math.abs(posMod(nl - lam + 180, 360) - 180);
    lam = nl;
    if (diff < PLACIDUS_TOL) return lam;
  }
  return Number.NaN;
}

/** Longitud eclíptica (latitud 0) del punto con ascensión recta `ra`. */
function eclDeRa(ra: number, e: number): number {
  const a = rad(ra);
  return posMod(deg(Math.atan2(Math.sin(a), Math.cos(a) * Math.cos(e))), 360);
}

export function casaDe(l: number, cusps: number[]): number {
  if (cusps.length !== 12) return 0;
  for (let i = 0; i < 12; i += 1) {
    const desde = cusps[i] ?? 0;
    const hasta = cusps[(i + 1) % 12] ?? 0;
    const tramo = posMod(hasta - desde, 360);
    if (posMod(l - desde, 360) < tramo) return i + 1;
  }
  return 12;
}

function anadirElemento(elements: Record<string, Record<string, string[]>>, id: string, l: number): void {
  const signo = Math.min(Math.floor(posMod(l, 360) / 30), 11);
  const el = ELEMENTOS[signo % 4] ?? "fire";
  const mo = MODALIDADES[signo % 3] ?? "cardinal";
  elements[el]![mo]!.push(id);
}

/** Aspectos entre cada par: orbe 8° (sextil 6°), +2° si interviene el Sol o la Luna. */
export function aspectos(
  ids: string[],
  bodies: Record<string, { lon: number }>,
): Array<{ a: string; b: string; kind: string; orb: number }> {
  const salida: Array<{ a: string; b: string; kind: string; orb: number }> = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = ids[i]!;
      const b = ids[j]!;
      const sep = Math.abs(posMod(bodies[a]!.lon - bodies[b]!.lon + 180, 360) - 180);
      const bono = a === "sun" || a === "moon" || b === "sun" || b === "moon" ? ORBE_LUMINARIA : 0;
      for (const [tipo, angulo] of Object.entries(ASPECTOS)) {
        const orbe = Math.abs(sep - angulo);
        const limite = (tipo === "sext" ? ORBE_SEXTIL : ORBE_MAYOR) + bono;
        if (orbe <= limite) {
          salida.push({ a, b, kind: tipo, orb: orbe });
          break;
        }
      }
    }
  }
  return salida;
}

/* ------------------------------------------------------------------------- */
/* Hora de nacimiento                                                        */
/* ------------------------------------------------------------------------- */

/** JD UT de una fecha gregoriana en hora local con huso `utcOffsetH` (Meeus 7.1). */
export function aJdUt(year: number, month: number, day: number, hour: number, minute: number, utcOffsetH: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const frac = (hour + minute / 60 - utcOffsetH) / 24;
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + frac + b - 1524.5;
}

export function jdASim(jdUT: number): number {
  return jdUT - SIM_EPOCH_JD;
}

export function simAJd(dateTime: number): number {
  return dateTime + SIM_EPOCH_JD;
}
