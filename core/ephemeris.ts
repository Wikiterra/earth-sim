/**
 * ephemeris.ts — lector de las efemérides precalculadas.
 *
 * Port 1:1 de `earth-sim-godot/core/ephemeris.gd`: interpola con Lagrange de 6
 * puntos sobre la longitud desenrollada localmente. Puro: recibe los bytes ya
 * cargados y no toca red ni disco. Tiempo en JD TT.
 *
 * El binario completo (`data/ephemeris.bin`, 10,5 MB) es el oráculo de las
 * pruebas; el navegador pedirá shards con el mismo formato de muestra (corte 5).
 */

/** Cuerpos del oráculo, en el orden de `ephemeris.json`. */
export const BODY_NAMES = [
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

export type BodyName = (typeof BODY_NAMES)[number];

export interface BodyHeader {
  offset: number;
  step_days: number;
  count: number;
  start_jd_tt: number;
  end_jd_tt: number;
}

export interface EphemerisHeader {
  version: number;
  epoch_jd_tt: number;
  end_jd_tt: number;
  bodies: Record<string, BodyHeader>;
}

export interface DeltaTTable {
  start_year: number;
  step_years: number;
  values_s: number[];
}

export interface Position {
  /** Longitud eclíptica aparente, en [0, 360). */
  lon: number;
  /** Latitud eclíptica aparente. */
  lat: number;
  /** Velocidad en longitud, °/día. */
  speed: number;
  retrograde: boolean;
}

const J2000 = 2451545.0;
const DAYS_PER_YEAR = 365.2425;

/** Módulo con signo del divisor (como `fposmod` de Godot). */
const posMod = (a: number, b: number): number => ((a % b) + b) % b;

/**
 * Interpola la posición con Lagrange de 6 puntos sobre la longitud desenrollada
 * localmente. `lon`/`lat` son las 6 muestras vecinas; `t` la fracción dentro del
 * stencil y `step` el paso en días. Lo usan el binario completo y los shards.
 */
export function interpolateLagrange(lon: Float64Array, lat: Float64Array, t: number, step: number): Position {
  const lon2 = lon[2] ?? 0;
  for (let k = 0; k < 6; k += 1) {
    lon[k] = lon2 + posMod((lon[k] ?? 0) - lon2 + 180.0, 360.0) - 180.0;
  }

  let vLon = 0;
  let dLon = 0;
  let vLat = 0;
  for (let j = 0; j < 6; j += 1) {
    const lonJ = lon[j] ?? 0;
    const latJ = lat[j] ?? 0;
    const uj = j - 2;
    let denom = 1;
    for (let m = 0; m < 6; m += 1) {
      if (m !== j) denom *= uj - (m - 2);
    }
    let num = 1;
    let dnum = 0;
    for (let m = 0; m < 6; m += 1) {
      if (m === j) continue;
      const f = t - (m - 2);
      dnum = dnum * f + num;
      num *= f;
    }
    const w = num / denom;
    vLon += w * lonJ;
    dLon += (dnum / denom) * lonJ;
    vLat += w * latJ;
  }

  const speed = dLon / step;
  return { lon: posMod(vLon, 360.0), lat: vLat, speed, retrograde: speed < 0 };
}

export class Ephemeris {
  private readonly view: DataView;
  private readonly header: EphemerisHeader;
  private readonly deltaT: DeltaTTable | null;

  constructor(header: EphemerisHeader, bin: ArrayBuffer, deltaT: DeltaTTable | null = null) {
    this.header = header;
    this.view = new DataView(bin);
    this.deltaT = deltaT;
  }

  /** ¿El instante cae en el rango válido de las efemérides? */
  inRange(jdTT: number): boolean {
    return jdTT >= this.header.epoch_jd_tt && jdTT <= this.header.end_jd_tt;
  }

  /** Posición aparente, o `null` fuera de rango o con un cuerpo desconocido. */
  position(body: string, jdTT: number): Position | null {
    if (!this.inRange(jdTT)) return null;
    const b = this.header.bodies[body];
    if (!b) return null;

    const step = b.step_days;
    const x = (jdTT - b.start_jd_tt) / step;
    const i = Math.floor(x);
    const t = x - i;

    const lon = new Float64Array(6);
    const lat = new Float64Array(6);
    for (let k = 0; k < 6; k += 1) {
      const base = b.offset + (i - 2 + k) * 8;
      lon[k] = this.view.getFloat32(base, true);
      lat[k] = this.view.getFloat32(base + 4, true);
    }

    return interpolateLagrange(lon, lat, t, step);
  }

  /** ΔT = TT − UT en días, interpolación lineal; extremo más cercano fuera de rango. */
  deltaTDays(jdUT: number): number {
    return deltaTFromTable(this.deltaT, jdUT);
  }
}

/** ΔT = TT − UT en días a partir de la tabla de `delta_t.json`. */
export function deltaTFromTable(table: DeltaTTable | null, jdUT: number): number {
  if (!table || table.values_s.length === 0) return 0;
  const n = table.values_s.length;
  const y = (jdUT - J2000) / DAYS_PER_YEAR + 2000.0;
  const x = Math.min(Math.max((y - table.start_year) / table.step_years, 0), n - 1);
  const i = Math.min(Math.floor(x), n - 2);
  const a = table.values_s[i] ?? 0;
  const b = table.values_s[i + 1] ?? a;
  return (a + (b - a) * (x - i)) / 86400;
}
