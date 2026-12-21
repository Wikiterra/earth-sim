/**
 * zones.ts — zona horaria con la que se muestra y se edita la hora.
 *
 * El tiempo del simulador es siempre UTC; una zona solo cambia cómo se ve y se
 * escribe la hora de la barra, y a qué meridiano apunta la segunda aguja del
 * reloj. Matemática pura (sin DOM): `Intl` da el horario de verano de las zonas
 * con nombre.
 */

import { UNIX_DAYS_TO_EPOCH } from "./dates";

export const UTC_ZONE = "UTC";
/** La zona del navegador. */
export const LOCAL_ZONE = "local";

/** Desfases fijos que se ofrecen, en minutos respecto a UTC. */
export const FIXED_OFFSETS: readonly number[] = [
  -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360, 390, 420, 480, 525, 540, 570, 600,
  630, 660, 720, 765, 780, 840,
];

/** Zonas con nombre (horario de verano incluido), de oeste a este. */
export const NAMED_ZONES: readonly string[] = [
  "Pacific/Honolulu",
  "America/Anchorage",
  "America/Los_Angeles",
  "America/Denver",
  "America/Mexico_City",
  "America/Chicago",
  "America/New_York",
  "America/Bogota",
  "America/Caracas",
  "America/Santiago",
  "America/Argentina/Buenos_Aires",
  "America/Sao_Paulo",
  "Atlantic/Azores",
  "Atlantic/Canary",
  "Europe/London",
  "Europe/Lisbon",
  "Europe/Madrid",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Athens",
  "Europe/Istanbul",
  "Europe/Moscow",
  "Africa/Cairo",
  "Africa/Lagos",
  "Africa/Johannesburg",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Bangkok",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
];

const FIXED = /^UTC([+-])(\d{1,2})(?::(\d{2}))?$/;

/** Texto de un desfase fijo: `UTC+5:30`, `UTC-3`, `UTC`. */
export function fixedId(minutes: number): string {
  if (minutes === 0) return UTC_ZONE;
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

/** Minutos de un desfase fijo, o `null` si no lo es. */
export function parseFixed(id: string): number | null {
  if (id === UTC_ZONE) return 0;
  const m = FIXED.exec(id);
  if (!m) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3] ?? 0);
  if (minutes > 14 * 60 || Number(m[3] ?? 0) > 59) return null;
  return m[1] === "-" ? -minutes : minutes;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string | undefined): Intl.DateTimeFormat {
  const key = zone ?? "";
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(key, f);
  }
  return f;
}

/** ¿Es una zona que el navegador entiende? */
export function isZone(id: string): boolean {
  if (id === UTC_ZONE || id === LOCAL_ZONE || parseFixed(id) !== null) return true;
  try {
    formatter(id);
    return true;
  } catch {
    return false;
  }
}

/** Desfase de la zona respecto a UTC, en minutos, en el instante `dateTime` (días del simulador). */
export function offsetMinutes(id: string, dateTime: number): number {
  const fixed = parseFixed(id);
  if (fixed !== null) return fixed;
  const ms = Math.round((dateTime + UNIX_DAYS_TO_EPOCH) * 1440) * 60_000;
  const parts = formatter(id === LOCAL_ZONE ? undefined : id).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  // El año 0..99 de `Date.UTC` se lee como 1900+; las fechas del simulador parten del año 1.
  const wall = get("year") < 100 ? new Date(asUtc).setUTCFullYear(get("year")) : asUtc;
  return Math.round((wall - Math.floor(ms / 60_000) * 60_000) / 60_000);
}

/** La hora de pared de la zona, escrita como si fuera UTC (se lee con `toParts`). */
export function toZoneDate(dateTime: number, id: string): number {
  return dateTime + offsetMinutes(id, dateTime) / 1440;
}

/** Inversa de `toZoneDate`: de la hora de pared de la zona al instante UTC. */
export function fromZoneDate(wall: number, id: string): number {
  const first = offsetMinutes(id, wall);
  const guess = wall - first / 1440;
  return wall - offsetMinutes(id, guess) / 1440;
}

/** Etiqueta corta del desfase de la zona en ese instante: `UTC`, `UTC+2`, `UTC-3:30`. */
export function zoneLabel(id: string, dateTime: number): string {
  return fixedId(offsetMinutes(id, dateTime));
}

/** Meridiano central de la zona (grados al este de Greenwich, en [−180, 180)). */
export function zoneLng(minutes: number): number {
  return ((((minutes / 4) + 180) % 360) + 360) % 360 - 180;
}
