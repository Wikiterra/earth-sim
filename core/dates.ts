/**
 * dates.ts — fecha de la simulación.
 *
 * Port de `earth-sim-godot/core/sim_date.gd`. `DateTime` son días (con
 * fracción) desde el 1.1.2017 00:00 UTC; conversión a y desde calendario
 * siempre en UTC y con resolución de un minuto.
 */

/** Días entre el 1.1.1970 y el 1.1.2017 (fecha cero de la simulación). */
export const UNIX_DAYS_TO_EPOCH = 17167;
/** Mes sinódico medio, en días: de luna nueva a luna nueva. */
export const SYNODIC_MONTH = 29.530588853;
/** Luna nueva de referencia (6.1.2000 18:14 UTC) en días Unix. */
export const NEW_MOON_EPOCH_DAYS = 10961.759722;

/** Módulo con signo del divisor (como `fposmod` de Godot). */
export function posMod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

export interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/**
 * Días de simulación para una fecha UTC. Un día fuera de su mes se desborda al
 * siguiente (31 de febrero = 3 de marzo), como en Godot.
 */
export function fromParts(year: number, month: number, day: number, hour: number, minute: number): number {
  const monthStart = Date.UTC(year, month - 1, 1) / 1000;
  return monthStart / 86400 - UNIX_DAYS_TO_EPOCH + (day - 1) + (hour * 60 + minute) / 1440;
}

/** Partes de calendario UTC, redondeando al minuto más cercano. */
export function toParts(dateTime: number): DateParts {
  const minutes = Math.round(dateTime * 1440) + UNIX_DAYS_TO_EPOCH * 1440;
  const date = new Date(minutes * 60_000);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
  };
}

/** Días desde la última luna nueva, en [0, MES_SINODICO). */
export function moonAge(dateTime: number): number {
  return posMod(dateTime + UNIX_DAYS_TO_EPOCH - NEW_MOON_EPOCH_DAYS, SYNODIC_MONTH);
}

/** Luna nueva que abre la lunación en la que cae `dateTime`. */
export function lunarMonthStart(dateTime: number): number {
  return dateTime - moonAge(dateTime);
}

/** Día de la lunación, 1..30 (el 30 solo cuando el mes tiene 30 días). */
export function lunarDay(dateTime: number): number {
  return Math.floor(moonAge(dateTime)) + 1;
}

/** Texto `AAAA-MM-DD HH:MM UTC`. */
export function text(dateTime: number): string {
  const p = toParts(dateTime);
  const dd = (n: number) => String(n).padStart(2, "0");
  return `${String(p.year).padStart(4, "0")}-${dd(p.month)}-${dd(p.day)} ${dd(p.hour)}:${dd(p.minute)} UTC`;
}

/** Hora UTC del día, en [0, 24). */
export function utcHours(dateTime: number): number {
  return posMod(dateTime, 1) * 24;
}

/** Longitud a [-180, 180). */
const dialWrap = (lng: number) => posMod(lng + 180, 360) - 180;

/**
 * Meridiano de cada número del reloj: la hora UTC a la que el Sol pasa por él
 * (12 en Greenwich, 0 en el antimeridiano). Crece hacia el oeste, como el Sol: en
 * el disco, en sentido horario, igual que el reloj del mapa de Gleason (1892).
 */
export function dialLng(hour: number): number {
  return dialWrap(15 * (12 - hour));
}

/** Meridiano donde es mediodía a esa hora UTC: por ahí va la aguja, siguiendo al Sol. */
export function noonLng(utcHour: number): number {
  return dialWrap(15 * (12 - utcHour));
}

export const DATE_FIELDS = ["year", "month", "day", "hour", "minute"] as const;
export type DateField = (typeof DATE_FIELDS)[number];

const LIMITS: Record<DateField, readonly [number, number]> = {
  year: [1, 9999],
  month: [1, 12],
  day: [1, 31],
  hour: [0, 23],
  minute: [0, 59],
};

/** La fecha con un campo cambiado; el día se recorta al mes (31 de abril = 30). */
export function withField(dateTime: number, field: DateField, value: number): number {
  const p = toParts(dateTime);
  p[field] = Math.min(Math.max(value, LIMITS[field][0]), LIMITS[field][1]);
  const last = new Date(Date.UTC(2000, p.month, 0));
  last.setUTCFullYear(p.year, p.month, 0);
  return fromParts(p.year, p.month, Math.min(p.day, last.getUTCDate()), p.hour, p.minute);
}

/** Sube o baja un campo. Día, hora y minuto arrastran al siguiente; mes y año, no el día. */
export function stepDate(dateTime: number, field: DateField, direction: 1 | -1): number {
  if (field === "day") return dateTime + direction;
  if (field === "hour") return dateTime + direction / 24;
  if (field === "minute") return dateTime + direction / 1440;
  const p = toParts(dateTime);
  if (field === "year") return withField(dateTime, "year", p.year + direction);
  const month = p.month - 1 + direction;
  const inYear = month < 0 || month > 11 ? withField(dateTime, "year", p.year + direction) : dateTime;
  return withField(inYear, "month", posMod(month, 12) + 1);
}
