/**
 * efemerides-shards.ts — efemérides por partes.
 *
 * El binario completo (10,5 MB) es el oráculo de las pruebas y no se sirve. La
 * app pide, por cuerpo y año, un fichero de decenas de KB que cubre el año más
 * un margen, y lo cachea. `tools/shard-ephemeris.mjs` genera los trozos con el
 * mismo cálculo del primer índice que hace este lector.
 */

import { interpolarLagrange, type Posicion } from "./efemerides";

export interface IndiceShards {
  version: number;
  epoch_jd_tt: number;
  end_jd_tt: number;
  margen_dias: number;
  bodies: Record<string, { start_jd_tt: number; step_days: number }>;
}

/** JD de una fecha gregoriana a las 0h UT (Meeus 7.1). */
export function jdDeFecha(year: number, month: number, day: number): number {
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
export function anioDeJd(jd: number): number {
  const z = Math.floor(jd + 0.5);
  const a = Math.floor((z - 1867216.25) / 36524.25);
  const b = z + 1 + a - Math.floor(a / 4);
  const c = b + 1524;
  const d = Math.floor((c - 122.1) / 365.25);
  const e = Math.floor(365.25 * d);
  const f = Math.floor((c - e) / 30.6001);
  const mes = f < 14 ? f - 1 : f - 13;
  return mes > 2 ? d - 4716 : d - 4715;
}

type Buscar = (url: string) => Promise<ArrayBuffer>;

export class EfemeridesPorPartes {
  /** Caché por `cuerpo/año`: bytes ya descargados. */
  private readonly cache = new Map<string, DataView>();

  constructor(
    private readonly indice: IndiceShards,
    private readonly base: string,
    private readonly buscar: Buscar = (url) => fetch(url).then((r) => r.arrayBuffer()),
  ) {}

  inRange(jdTT: number): boolean {
    return jdTT >= this.indice.epoch_jd_tt && jdTT <= this.indice.end_jd_tt;
  }

  /** Posición aparente; pide (y cachea) el fichero del año. */
  async position(cuerpo: string, jdTT: number): Promise<Posicion | null> {
    if (!this.inRange(jdTT)) return null;
    const rejilla = this.indice.bodies[cuerpo];
    if (!rejilla) return null;

    const anio = anioDeJd(jdTT);
    const clave = `${cuerpo}/${anio}`;
    let vista = this.cache.get(clave);
    if (!vista) {
      const bytes = await this.buscar(`${this.base}/${cuerpo}/${anio}.bin`);
      vista = new DataView(bytes);
      this.cache.set(clave, vista);
    }

    const { start_jd_tt, step_days } = rejilla;
    const jdDesde = jdDeFecha(anio, 1, 1) - this.indice.margen_dias;
    const i0 = Math.max(0, Math.floor((jdDesde - start_jd_tt) / step_days));
    const indiceGlobal = Math.floor((jdTT - start_jd_tt) / step_days);
    const local = indiceGlobal - i0;
    const t = (jdTT - start_jd_tt) / step_days - indiceGlobal;

    const lon = new Float64Array(6);
    const lat = new Float64Array(6);
    for (let k = 0; k < 6; k += 1) {
      const base = (local - 2 + k) * 8;
      if (base < 0 || base + 8 > vista.byteLength) return null;
      lon[k] = vista.getFloat32(base, true);
      lat[k] = vista.getFloat32(base + 4, true);
    }

    return interpolarLagrange(lon, lat, t, step_days);
  }

  /** Cuerpos disponibles en el índice. */
  cuerpos(): string[] {
    return Object.keys(this.indice.bodies);
  }
}
