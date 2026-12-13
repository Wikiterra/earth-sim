/**
 * efemerides.ts — lector de las efemérides precalculadas.
 *
 * Port 1:1 de `earth-sim-godot/core/ephemeris.gd`: interpola con Lagrange de 6
 * puntos sobre la longitud desenrollada localmente. Puro: recibe los bytes ya
 * cargados y no toca red ni disco. Tiempo en JD TT.
 *
 * El binario completo (`data/ephemeris.bin`, 10,5 MB) es el oráculo de las
 * pruebas; el navegador pedirá shards con el mismo formato de muestra (corte 5).
 */

/** Cuerpos del oráculo, en el orden de `ephemeris.json`. */
export const CUERPOS = [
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

export type Cuerpo = (typeof CUERPOS)[number];

export interface CabeceraCuerpo {
  offset: number;
  step_days: number;
  count: number;
  start_jd_tt: number;
  end_jd_tt: number;
}

export interface CabeceraEfemerides {
  version: number;
  epoch_jd_tt: number;
  end_jd_tt: number;
  bodies: Record<string, CabeceraCuerpo>;
}

export interface TablaDeltaT {
  start_year: number;
  step_years: number;
  values_s: number[];
}

export interface Posicion {
  /** Longitud eclíptica aparente, en [0, 360). */
  lon: number;
  /** Latitud eclíptica aparente. */
  lat: number;
  /** Velocidad en longitud, °/día. */
  speed: number;
  retrograde: boolean;
}

const J2000 = 2451545.0;
const DIAS_POR_ANIO = 365.2425;

/** Módulo con signo del divisor (como `fposmod` de Godot). */
const posMod = (a: number, b: number): number => ((a % b) + b) % b;

/**
 * Interpola la posición con Lagrange de 6 puntos sobre la longitud desenrollada
 * localmente. `lon`/`lat` son las 6 muestras vecinas; `t` la fracción dentro del
 * stencil y `step` el paso en días. Lo usan el binario completo y los shards.
 */
export function interpolarLagrange(lon: Float64Array, lat: Float64Array, t: number, step: number): Posicion {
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

export class Efemerides {
  private readonly vista: DataView;
  private readonly cabecera: CabeceraEfemerides;
  private readonly deltaT: TablaDeltaT | null;

  constructor(cabecera: CabeceraEfemerides, bin: ArrayBuffer, deltaT: TablaDeltaT | null = null) {
    this.cabecera = cabecera;
    this.vista = new DataView(bin);
    this.deltaT = deltaT;
  }

  /** ¿El instante cae en el rango válido de las efemérides? */
  inRange(jdTT: number): boolean {
    return jdTT >= this.cabecera.epoch_jd_tt && jdTT <= this.cabecera.end_jd_tt;
  }

  /** Posición aparente, o `null` fuera de rango o con un cuerpo desconocido. */
  position(body: string, jdTT: number): Posicion | null {
    if (!this.inRange(jdTT)) return null;
    const b = this.cabecera.bodies[body];
    if (!b) return null;

    const step = b.step_days;
    const x = (jdTT - b.start_jd_tt) / step;
    const i = Math.floor(x);
    const t = x - i;

    const lon = new Float64Array(6);
    const lat = new Float64Array(6);
    for (let k = 0; k < 6; k += 1) {
      const base = b.offset + (i - 2 + k) * 8;
      lon[k] = this.vista.getFloat32(base, true);
      lat[k] = this.vista.getFloat32(base + 4, true);
    }

    return interpolarLagrange(lon, lat, t, step);
  }

  /** ΔT = TT − UT en días, interpolación lineal; extremo más cercano fuera de rango. */
  deltaTDays(jdUT: number): number {
    return deltaTDeTabla(this.deltaT, jdUT);
  }
}

/** ΔT = TT − UT en días a partir de la tabla de `delta_t.json`. */
export function deltaTDeTabla(tabla: TablaDeltaT | null, jdUT: number): number {
  if (!tabla || tabla.values_s.length === 0) return 0;
  const n = tabla.values_s.length;
  const y = (jdUT - J2000) / DIAS_POR_ANIO + 2000.0;
  const x = Math.min(Math.max((y - tabla.start_year) / tabla.step_years, 0), n - 1);
  const i = Math.min(Math.floor(x), n - 2);
  const a = tabla.values_s[i] ?? 0;
  const b = tabla.values_s[i + 1] ?? a;
  return (a + (b - a) * (x - i)) / 86400;
}
