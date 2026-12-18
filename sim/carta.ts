/**
 * carta.ts — sesión de carta natal.
 *
 * Port de `earth-sim-godot/core/chart_session.gd`: abrir una carta por id (un
 * perfil del usuario o un preajuste de `data/historical.json`), calcularla, y
 * **llevar la simulación a la fecha y el lugar del nacimiento**, guardando lo
 * anterior para restaurarlo al salir. Cualquier cambio de fecha del usuario sale
 * del modo Carta y manda la fecha nueva.
 */

import { gast, jdASim, construirCarta, cartaDelMomento, oblicuidad, type Carta, type EstrellaFija, type PosicionCarta } from "../core/natal";
import type { EfemeridesPorPartes } from "../core/efemerides-shards";
import type { Estado } from "./estado";

export interface Preajuste {
  id: string;
  name_es: string;
  name_en: string;
  kind: string;
  reliability: string;
  date_text: string;
  place: string;
  lat: number;
  lon: number;
  jd_ut: number;
  gast: number;
  eps: number;
  positions: Record<string, { lon: number; lat: number }>;
  note_es?: string;
  note_en?: string;
}

export interface Perfil {
  id: string;
  name: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  utc_offset_h: number;
  lat: number;
  lon: number;
  time_unknown: boolean;
}

export interface OpcionesCarta {
  estado: Estado;
  preajustes: Preajuste[];
  estrellas: EstrellaFija[];
  /** Efemérides por partes; solo hace falta para perfiles, no para preajustes. */
  partes: () => Promise<{ efemerides: EfemeridesPorPartes; deltaTDays: (jd: number) => number } | null>;
}

/** Fecha y lugar previos a entrar en la carta. */
interface Previa {
  DateTime: number;
  ObserverLat: number;
  ObserverLong: number;
}

export class SesionCarta {
  private previa: Previa | null = null;
  /** Fecha congelada al entrar; si la simulación se aleja de ella, manda el usuario. */
  private fijada: number | null = null;
  private readonly oyente: () => void;

  constructor(private readonly opciones: OpcionesCarta) {
    // Si el usuario cambia la fecha, se sale del modo sin restaurar nada.
    this.oyente = opciones.estado.on(() => {
      const e = opciones.estado;
      if (e.ChartMode && this.fijada !== null && Math.abs(e.DateTime - this.fijada) > 1e-6) {
        this.previa = null;
        this.fijada = null;
        e.ChartMode = false;
        e.ChartProfileId = "";
        e.chart = null;
        e.chartHover = null;
      }
    });
  }

  /** Abre un preajuste: sus posiciones vienen calculadas y no tocan la red. */
  abrirPreajuste(id: string): Carta | null {
    const entrada = this.opciones.preajustes.find((p) => p.id === id);
    if (!entrada) return null;

    const esHoraConocida = entrada.reliability === "H";
    const carta = construirCarta(
      { ...entrada.positions, _jd_tt: entrada.jd_ut + 0 } as unknown as Record<string, PosicionCarta>,
      entrada.gast,
      entrada.eps,
      entrada.lat,
      entrada.lon,
      esHoraConocida,
      this.opciones.estrellas,
    );
    this.entrar(entrada.id, carta, entrada.jd_ut, entrada.lat, entrada.lon);
    return carta;
  }

  /** Abre un perfil del usuario: pide las efemérides por partes de su fecha. */
  async abrirPerfil(perfil: Perfil): Promise<Carta | null> {
    const datos = await this.opciones.partes();
    if (!datos) return null;
    const { efemerides, deltaTDays } = datos;

    const jdUt = jdDePerfil(perfil);
    const hasTime = !perfil.time_unknown;
    const dia0 = Math.floor(jdUt + 0.5) - 0.5;
    const jd = hasTime ? jdUt : dia0 + 0.5;
    const jdTT = jd + deltaTDays(jd);

    const posiciones: Record<string, PosicionCarta | number> = { _jd_tt: jdTT };
    const cuerpos = efemerides.cuerpos();
    const resultados = await Promise.all(cuerpos.map((c) => efemerides.position(c, jdTT)));
    cuerpos.forEach((cuerpo, i) => {
      const p = resultados[i];
      if (p) posiciones[cuerpo] = p;
    });

    const carta = construirCarta(
      posiciones,
      gast(jd, deltaTDays),
      oblicuidad(jdTT),
      perfil.lat,
      perfil.lon,
      hasTime,
      this.opciones.estrellas,
    );
    // La carta "de referencia" del oráculo usa `for_moment`; aquí se replica para
    // no depender del binario completo.
    if (!hasTime) {
      const m0 = await efemerides.position("moon", dia0 + deltaTDays(dia0));
      const m1 = await efemerides.position("moon", dia0 + 1 + deltaTDays(dia0 + 1));
      (carta as Carta & { moon_range?: Array<number | null> }).moon_range = [m0?.lon ?? null, m1?.lon ?? null];
    }

    this.entrar(perfil.id, carta, jdUt, perfil.lat, perfil.lon);
    return carta;
  }

  salir(): void {
    const e = this.opciones.estado;
    if (e.ChartMode && this.previa) {
      e.DateTime = this.previa.DateTime;
      e.ObserverLat = this.previa.ObserverLat;
      e.ObserverLong = this.previa.ObserverLong;
    }
    this.previa = null;
    e.ChartMode = false;
    e.ChartProfileId = "";
    e.chart = null;
    e.chartHover = null;
    e.update();
  }

  private entrar(id: string, carta: Carta, jdUt: number, lat: number, lon: number): void {
    const e = this.opciones.estado;
    if (!e.ChartMode) {
      this.previa = { DateTime: e.DateTime, ObserverLat: e.ObserverLat, ObserverLong: e.ObserverLong };
    }
    e.ChartMode = true;
    e.ChartProfileId = id;
    e.chart = carta;
    e.chartHover = null;
    // El viaje al pasado: la simulación se va al día (y la hora) del nacimiento.
    e.DateTime = jdASim(jdUt);
    e.ObserverLat = lat;
    e.ObserverLong = lon;
    e.update();
    this.fijada = e.DateTime;
  }

  dispose(): void {
    this.oyente();
  }
}

/** JD UT de una fecha civil con huso (Meeus 7.1, igual que natal.ts). */
export function jdDePerfil(p: Perfil): number {
  let y = p.year;
  let m = p.month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const frac = (p.hour + p.minute / 60 - p.utc_offset_h) / 24;
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + p.day + frac + b - 1524.5;
}

/** Carta de un instante con el binario completo (pruebas y depuración). */
export { cartaDelMomento };
