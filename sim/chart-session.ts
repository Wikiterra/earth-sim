/**
 * carta.ts — sesión de carta natal.
 *
 * Port de `earth-sim-godot/core/chart_session.gd`: abrir una carta por id (un
 * perfil del usuario o un preajuste de `data/historical.json`), calcularla, y
 * **llevar la simulación a la fecha y el lugar del nacimiento**, guardando lo
 * anterior para restaurarlo al salir. Cualquier cambio de fecha del usuario sale
 * del modo Carta y manda la fecha nueva.
 */

import { gast, jdToSim, buildChart, chartOfMoment, obliquity, type Chart, type FixedStar, type ChartPosition } from "../core/natal";
import type { ShardedEphemeris } from "../core/ephemeris-shards";
import type { SimState } from "./state";

export interface Preset {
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

export interface Profile {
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

export interface ChartOptions {
  state: SimState;
  presets: Preset[];
  stars: FixedStar[];
  /** Efemérides por partes; solo hace falta para perfiles, no para preajustes. */
  toParts: () => Promise<{ ephemeris: ShardedEphemeris; deltaTDays: (jd: number) => number } | null>;
}

/** Fecha y lugar previos a entrar en la carta. */
interface Snapshot {
  DateTime: number;
  ObserverLat: number;
  ObserverLong: number;
}

export class ChartSession {
  private snapshot: Snapshot | null = null;
  /** Fecha congelada al entrar; si la simulación se aleja de ella, manda el usuario. */
  private pinned: number | null = null;
  private readonly listener: () => void;

  constructor(private readonly options: ChartOptions) {
    // Si el usuario cambia la fecha, se sale del modo sin restaurar nada.
    this.listener = options.state.on(() => {
      const e = options.state;
      if (e.ChartMode && this.pinned !== null && Math.abs(e.DateTime - this.pinned) > 1e-6) {
        this.snapshot = null;
        this.pinned = null;
        e.ChartMode = false;
        e.ChartProfileId = "";
        e.chart = null;
        e.chartHover = null;
      }
    });
  }

  /** Abre un preajuste: sus posiciones vienen calculadas y no tocan la red. */
  openPreset(id: string): Chart | null {
    const entry = this.options.presets.find((p) => p.id === id);
    if (!entry) return null;

    const isTimeKnown = entry.reliability === "H";
    const chart = buildChart(
      { ...entry.positions, _jd_tt: entry.jd_ut + 0 } as unknown as Record<string, ChartPosition>,
      entry.gast,
      entry.eps,
      entry.lat,
      entry.lon,
      isTimeKnown,
      this.options.stars,
    );
    this.enter(entry.id, chart, entry.jd_ut, entry.lat, entry.lon);
    return chart;
  }

  /** Abre un perfil del usuario: pide las efemérides por partes de su fecha. */
  async openProfile(profile: Profile): Promise<Chart | null> {
    const data = await this.options.toParts();
    if (!data) return null;
    const { ephemeris, deltaTDays } = data;

    const jdUt = jdOfProfile(profile);
    const hasTime = !profile.time_unknown;
    const day0 = Math.floor(jdUt + 0.5) - 0.5;
    const jd = hasTime ? jdUt : day0 + 0.5;
    const jdTT = jd + deltaTDays(jd);

    const positions: Record<string, ChartPosition | number> = { _jd_tt: jdTT };
    const bodies = ephemeris.bodies();
    const results = await Promise.all(bodies.map((c) => ephemeris.position(c, jdTT)));
    bodies.forEach((body, i) => {
      const p = results[i];
      if (p) positions[body] = p;
    });

    const chart = buildChart(
      positions,
      gast(jd, deltaTDays),
      obliquity(jdTT),
      profile.lat,
      profile.lon,
      hasTime,
      this.options.stars,
    );
    // La carta "de referencia" del oráculo usa `for_moment`; aquí se replica para
    // no depender del binario completo.
    if (!hasTime) {
      const m0 = await ephemeris.position("moon", day0 + deltaTDays(day0));
      const m1 = await ephemeris.position("moon", day0 + 1 + deltaTDays(day0 + 1));
      (chart as Chart & { moon_range?: Array<number | null> }).moon_range = [m0?.lon ?? null, m1?.lon ?? null];
    }

    this.enter(profile.id, chart, jdUt, profile.lat, profile.lon);
    return chart;
  }

  leave(): void {
    const e = this.options.state;
    if (e.ChartMode && this.snapshot) {
      e.DateTime = this.snapshot.DateTime;
      e.ObserverLat = this.snapshot.ObserverLat;
      e.ObserverLong = this.snapshot.ObserverLong;
    }
    this.snapshot = null;
    e.ChartMode = false;
    e.ChartProfileId = "";
    e.chart = null;
    e.chartHover = null;
    e.update();
  }

  private enter(id: string, chart: Chart, jdUt: number, lat: number, lon: number): void {
    const e = this.options.state;
    if (!e.ChartMode) {
      this.snapshot = { DateTime: e.DateTime, ObserverLat: e.ObserverLat, ObserverLong: e.ObserverLong };
    }
    e.ChartMode = true;
    e.ChartProfileId = id;
    e.chart = chart;
    e.chartHover = null;
    // El viaje al pasado: la simulación se va al día (y la hora) del nacimiento.
    e.DateTime = jdToSim(jdUt);
    e.ObserverLat = lat;
    e.ObserverLong = lon;
    e.update();
    this.pinned = e.DateTime;
  }

  dispose(): void {
    this.listener();
  }
}

/** JD UT de una fecha civil con huso (Meeus 7.1, igual que natal.ts). */
export function jdOfProfile(p: Profile): number {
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
export { chartOfMoment };
