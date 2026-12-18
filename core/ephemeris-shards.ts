/**
 * ephemeris-shards.ts — efemérides por partes.
 *
 * El binario completo (10,5 MB) es el oráculo de las pruebas y no se sirve. La
 * app pide, por cuerpo y año, un fichero de decenas de KB que cubre el año más
 * un margen, y lo cachea. `tools/shard-ephemeris.mjs` genera los trozos con el
 * mismo cálculo del primer índice que hace este lector.
 */

import { interpolateLagrange, type Position } from "./ephemeris";

export interface ShardIndex {
  version: number;
  epoch_jd_tt: number;
  end_jd_tt: number;
  margen_dias: number;
  bodies: Record<string, { start_jd_tt: number; step_days: number }>;
}

/** JD de una fecha gregoriana a las 0h UT (Meeus 7.1). */
export function jdFromDate(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
}

/** Año gregoriano de un JD (con medio día para caer en la fecha civil). */
export function yearFromJd(jd: number): number {
  const z = Math.floor(jd + 0.5);
  const a = Math.floor((z - 1867216.25) / 36524.25);
  const b = z + 1 + a - Math.floor(a / 4);
  const c = b + 1524;
  const d = Math.floor((c - 122.1) / 365.25);
  const e = Math.floor(365.25 * d);
  const f = Math.floor((c - e) / 30.6001);
  const month = f < 14 ? f - 1 : f - 13;
  return month > 2 ? d - 4716 : d - 4715;
}

type Fetcher = (url: string) => Promise<ArrayBuffer>;

export class ShardedEphemeris {
  /** Caché por `cuerpo/año`: bytes ya descargados. */
  private readonly cache = new Map<string, DataView>();

  constructor(
    private readonly index: ShardIndex,
    private readonly base: string,
    private readonly fetcher: Fetcher = (url) => fetch(url).then((r) => r.arrayBuffer()),
  ) {}

  inRange(jdTT: number): boolean {
    return jdTT >= this.index.epoch_jd_tt && jdTT <= this.index.end_jd_tt;
  }

  /** Posición aparente; pide (y cachea) el fichero del año. */
  async position(body: string, jdTT: number): Promise<Position | null> {
    if (!this.inRange(jdTT)) return null;
    const grid = this.index.bodies[body];
    if (!grid) return null;

    const year = yearFromJd(jdTT);
    const key = `${body}/${year}`;
    let view = this.cache.get(key);
    if (!view) {
      const bytes = await this.fetcher(`${this.base}/${body}/${year}.bin`);
      view = new DataView(bytes);
      this.cache.set(key, view);
    }

    const { start_jd_tt, step_days } = grid;
    const jdFrom = jdFromDate(year, 1, 1) - this.index.margen_dias;
    const i0 = Math.max(0, Math.floor((jdFrom - start_jd_tt) / step_days));
    const globalIndex = Math.floor((jdTT - start_jd_tt) / step_days);
    const local = globalIndex - i0;
    const t = (jdTT - start_jd_tt) / step_days - globalIndex;

    const lon = new Float64Array(6);
    const lat = new Float64Array(6);
    for (let k = 0; k < 6; k += 1) {
      const base = (local - 2 + k) * 8;
      if (base < 0 || base + 8 > view.byteLength) return null;
      lon[k] = view.getFloat32(base, true);
      lat[k] = view.getFloat32(base + 4, true);
    }

    return interpolateLagrange(lon, lat, t, step_days);
  }

  /** Cuerpos disponibles en el índice. */
  bodies(): string[] {
    return Object.keys(this.index.bodies);
  }
}
