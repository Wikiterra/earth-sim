/**
 * fechas.ts — fecha de la simulación.
 *
 * Port de `earth-sim-godot/core/sim_date.gd`. `DateTime` son días (con
 * fracción) desde el 1.1.2017 00:00 UTC; conversión a y desde calendario
 * siempre en UTC y con resolución de un minuto.
 */

/** Días entre el 1.1.1970 y el 1.1.2017 (fecha cero de la simulación). */
export const DIAS_UNIX_HASTA_CERO = 17167;
/** Mes sinódico medio, en días: de luna nueva a luna nueva. */
export const MES_SINODICO = 29.530588853;
/** Luna nueva de referencia (6.1.2000 18:14 UTC) en días Unix. */
export const LUNA_NUEVA_EPOCA_DIAS = 10961.759722;

/** Módulo con signo del divisor (como `fposmod` de Godot). */
export function posMod(a: number, b: number): number {
  return ((a % b) + b) % b;
}

export interface PartesFecha {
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
export function desdePartes(year: number, month: number, day: number, hour: number, minute: number): number {
  const inicioMes = Date.UTC(year, month - 1, 1) / 1000;
  return inicioMes / 86400 - DIAS_UNIX_HASTA_CERO + (day - 1) + (hour * 60 + minute) / 1440;
}

/** Partes de calendario UTC, redondeando al minuto más cercano. */
export function partes(dateTime: number): PartesFecha {
  const minutos = Math.round(dateTime * 1440) + DIAS_UNIX_HASTA_CERO * 1440;
  const fecha = new Date(minutos * 60_000);
  return {
    year: fecha.getUTCFullYear(),
    month: fecha.getUTCMonth() + 1,
    day: fecha.getUTCDate(),
    hour: fecha.getUTCHours(),
    minute: fecha.getUTCMinutes(),
  };
}

/** Días desde la última luna nueva, en [0, MES_SINODICO). */
export function edadLunar(dateTime: number): number {
  return posMod(dateTime + DIAS_UNIX_HASTA_CERO - LUNA_NUEVA_EPOCA_DIAS, MES_SINODICO);
}

/** Luna nueva que abre la lunación en la que cae `dateTime`. */
export function inicioMesLunar(dateTime: number): number {
  return dateTime - edadLunar(dateTime);
}

/** Día de la lunación, 1..30 (el 30 solo cuando el mes tiene 30 días). */
export function diaLunar(dateTime: number): number {
  return Math.floor(edadLunar(dateTime)) + 1;
}

/** Texto `AAAA-MM-DD HH:MM UTC`. */
export function texto(dateTime: number): string {
  const p = partes(dateTime);
  const dd = (n: number) => String(n).padStart(2, "0");
  return `${String(p.year).padStart(4, "0")}-${dd(p.month)}-${dd(p.day)} ${dd(p.hour)}:${dd(p.minute)} UTC`;
}
