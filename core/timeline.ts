/**
 * timeline.ts — el deslizador de tiempo (UTC), que abarca un día o un año, y los
 * ritmos de reproducción: cada ciclo (día, semana, mes, año) pasa entero en unos
 * segundos. También las lunas nuevas, que usan los eclipses.
 */

import { fromParts, UNIX_DAYS_TO_EPOCH, toParts, posMod } from "./dates";

const MINUTE = 1 / 1440;
/** JD de la medianoche que abre el día cero de la simulación. */
const JD_ZERO = 2440587.5 + UNIX_DAYS_TO_EPOCH;

export interface Tick {
  /** Días desde el inicio de la ventana. */
  offset: number;
  /** Las mayores llevan línea; las que tienen rótulo, texto. */
  major: boolean;
  label?: string;
}

export interface TimeWindow {
  start: number;
  duration: number;
  /** Paso del deslizador, en días. */
  step: number;
  ticks: Tick[];
}

/**
 * Luna nueva de la lunación `k` (k = 0 en enero de 2000), en días de
 * simulación. Meeus, cap. 49, con los términos mayores: error de pocos minutos.
 */
export function newMoon(k: number): number {
  const rad = Math.PI / 180;
  const t = k / 1236.85;
  const e = 1 - 0.002516 * t;
  const m = (2.5534 + 29.1053567 * k) * rad;
  const n = (201.5643 + 385.81693528 * k) * rad;
  const f = (160.7108 + 390.67050284 * k) * rad;
  const jde =
    2451550.09766 +
    29.530588861 * k +
    0.00015437 * t * t -
    0.4072 * Math.sin(n) +
    0.17241 * e * Math.sin(m) +
    0.01608 * Math.sin(2 * n) +
    0.01039 * Math.sin(2 * f) +
    0.00739 * e * Math.sin(n - m) -
    0.00514 * e * Math.sin(n + m) +
    0.00208 * e * e * Math.sin(2 * m) -
    0.00111 * Math.sin(n - 2 * f);
  return jde - JD_ZERO;
}

/** Índice de la lunación en la que cae `dias`. */
export function lunation(days: number): number {
  let k = Math.floor((days + JD_ZERO - 2451550.09766) / 29.530588861);
  // La media se separa de la verdadera menos de un día: como mucho un ajuste.
  if (newMoon(k) > days + MINUTE / 2) k -= 1;
  else if (newMoon(k + 1) <= days + MINUTE / 2) k += 1;
  return k;
}

export interface Labels {
  /** Nombre corto del mes (1-12). */
  month(month: number): string;
}

/** El año que contiene `dias`, en días, con sus meses. */
export function yearWindow(days: number, labels: Labels): TimeWindow {
  // Las fechas tienen resolución de un minuto: sin este margen se caería en el año anterior.
  const { year } = toParts(days + MINUTE / 2);
  const start = fromParts(year, 1, 1, 0, 0);
  const duration = fromParts(year + 1, 1, 1, 0, 0) - start;
  const ticks: Tick[] = [];
  for (let m = 1; m <= 13; m += 1) {
    const offset = fromParts(year, m, 1, 0, 0) - start;
    ticks.push({ offset, major: true });
    if (m <= 12) ticks.push({ offset: offset + 15, major: false, label: labels.month(m) });
  }
  return { start, duration, step: 1, ticks };
}

/** El día que contiene `dias`, en cuartos de hora, rotulado cada tres horas. */
export function dayWindow(days: number): TimeWindow {
  const ticks: Tick[] = [];
  for (let h = 0; h <= 24; h += 1) {
    const major = h % 3 === 0;
    ticks.push({ offset: h / 24, major, ...(major && h < 24 ? { label: `${String(h).padStart(2, "0")}h` } : {}) });
  }
  return { start: Math.floor(days + MINUTE / 2), duration: 1, step: 15 * MINUTE, ticks };
}

/**
 * Nueva fecha al poner el deslizador en `paso` pasos desde el inicio. Se
 * conserva lo que es más fino que el paso: en la vista de año, la hora del día.
 */
export function dateAtStep(v: TimeWindow, days: number, step: number): number {
  const remainder = posMod(days - v.start + MINUTE / 2, v.step) - MINUTE / 2;
  const next = v.start + step * v.step + remainder;
  return Math.min(Math.max(next, v.start), v.start + v.duration - MINUTE);
}

/** Cuánto dura cada ciclo y en cuántos segundos se reproduce. */
export const CYCLES = {
  day: { days: 1, seconds: 10 },
  week: { days: 7, seconds: 20 },
  month: { days: 30, seconds: 30 },
  year: { days: 365, seconds: 60 },
} as const;
export type Cycle = keyof typeof CYCLES;

/** Días de simulación que avanza cada segundo de reproducción. */
export function daysPerSecond(cycle: Cycle): number {
  return CYCLES[cycle].days / CYCLES[cycle].seconds;
}
