/**
 * timeline.ts — las ventanas del deslizador de tiempo.
 *
 * Cada vista enseña un tramo de calendario (UTC) con su paso y sus
 * particiones: la hora en minutos, el día en horas, la semana y la lunación en
 * días y el año en meses. Todo en días de simulación, sin DOM.
 */

import { fromParts, UNIX_DAYS_TO_EPOCH, toParts, posMod } from "./dates";

export const VIEWS = ["hour", "day", "week", "moon", "year"] as const;
export type View = (typeof VIEWS)[number];

const MINUTE = 1 / 1440;
const HOUR = 1 / 24;
/** JD de la medianoche que abre el día cero de la simulación. */
const JD_ZERO = 2440587.5 + UNIX_DAYS_TO_EPOCH;

export interface Tick {
  /** Días desde el inicio de la ventana. */
  offset: number;
  /** Las mayores llevan línea larga; las que tienen rótulo, texto. */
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

const pad2 = (n: number) => String(n).padStart(2, "0");

export interface Labels {
  /** Nombre corto del mes (1-12) y del día de la semana (0 = lunes). */
  month(month: number): string;
  weekday(day: number): string;
}

/** La ventana de la vista que contiene `dias`. */
export function timeWindow(view: View, days: number, labels: Labels): TimeWindow {
  // Las fechas tienen resolución de un minuto: sin este margen, 10:00 caería en las 09.
  const now = days + MINUTE / 2;
  const ticks: Tick[] = [];
  if (view === "hour") {
    const start = Math.floor(now / HOUR) * HOUR;
    const { hour } = toParts(start);
    for (let i = 0; i <= 60; i += 1) {
      const major = i % 10 === 0;
      ticks.push({ offset: i * MINUTE, major, ...(major && i < 60 ? { label: `${pad2(hour)}:${pad2(i)}` } : {}) });
    }
    return { start, duration: HOUR, step: MINUTE, ticks };
  }
  if (view === "day") {
    for (let i = 0; i <= 24; i += 1) {
      ticks.push({ offset: i * HOUR, major: i % 3 === 0, ...(i % 3 === 0 && i < 24 ? { label: `${pad2(i)}h` } : {}) });
    }
    return { start: Math.floor(now), duration: 1, step: 15 * MINUTE, ticks };
  }
  if (view === "week") {
    // El día cero (1.1.2017) fue domingo; las semanas empiezan en lunes.
    const start = Math.floor(now) - posMod(Math.floor(now) + 6, 7);
    for (let i = 0; i <= 7; i += 1) {
      ticks.push({ offset: i, major: true });
      if (i < 7) {
        ticks.push({ offset: i + 0.5, major: false, label: `${labels.weekday(i)} ${toParts(start + i).day}` });
      }
    }
    return { start, duration: 7, step: HOUR, ticks };
  }
  if (view === "moon") {
    const k = lunation(days);
    const start = newMoon(k);
    const duration = newMoon(k + 1) - start;
    for (let i = 0; i < duration; i += 1) ticks.push({ offset: i, major: false });
    ["●", "◐", "○", "◑"].forEach((phaseGlyph, i) => ticks.push({ offset: (duration * i) / 4, major: true, label: phaseGlyph }));
    return { start, duration, step: 6 * HOUR, ticks };
  }
  const { year } = toParts(now);
  const start = fromParts(year, 1, 1, 0, 0);
  const duration = fromParts(year + 1, 1, 1, 0, 0) - start;
  for (let m = 1; m <= 13; m += 1) {
    const offset = fromParts(year, m, 1, 0, 0) - start;
    ticks.push({ offset, major: true });
    if (m <= 12) ticks.push({ offset: offset + 15, major: false, label: labels.month(m) });
  }
  return { start, duration, step: 1, ticks };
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

/** La misma posición en la ventana anterior (−1) o siguiente (+1). */
export function shiftWindow(view: View, days: number, direction: 1 | -1): number {
  if (view === "hour") return days + direction * HOUR;
  if (view === "day") return days + direction;
  if (view === "week") return days + direction * 7;
  if (view === "moon") {
    const k = lunation(days);
    const age = days - newMoon(k);
    const span = newMoon(k + direction + 1) - newMoon(k + direction);
    return newMoon(k + direction) + Math.min(age, span - MINUTE);
  }
  const p = toParts(days);
  // El 29 de febrero cae en el 28 los años que no lo tienen.
  const day = p.month === 2 && p.day === 29 ? 28 : p.day;
  return fromParts(p.year + direction, p.month, day, p.hour, p.minute);
}

/** Velocidades de reproducción, en días por segundo, de tiempo real a un año. */
export const SPEEDS = [
  { key: "speed_real", days: 1 / 86_400 },
  { key: "speed_min", days: MINUTE },
  { key: "speed_10min", days: 10 * MINUTE },
  { key: "speed_hour", days: HOUR },
  { key: "speed_6h", days: 6 * HOUR },
  { key: "speed_day", days: 1 },
  { key: "speed_week", days: 7 },
  { key: "speed_month", days: 30 },
  { key: "speed_year", days: 365 },
] as const;

/** Con cada vista, una velocidad que la recorre en menos de un minuto o poco más. */
export const DEFAULT_SPEED: Record<View, number> = { hour: 1, day: 3, week: 4, moon: 5, year: 6 };

/** Las velocidades que tienen sentido en cada vista (índices de `SPEEDS`). */
export const VIEW_SPEEDS: Record<View, readonly number[]> = {
  hour: [0, 1, 2],
  day: [0, 1, 2, 3, 4],
  week: [3, 4, 5],
  moon: [4, 5, 6],
  year: [5, 6, 7, 8],
};

/** La fecha dentro de la ventana, dando la vuelta por el otro extremo si se sale. */
export function wrapInWindow(v: TimeWindow, days: number): number {
  const offset = days - v.start;
  if (offset >= 0 && offset < v.duration) return days;
  return v.start + (((offset % v.duration) + v.duration) % v.duration);
}
