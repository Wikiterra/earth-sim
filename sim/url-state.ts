/**
 * url-state.ts — la URL lleva solo lo que se comparte (forma, fecha, observador y,
 * a pie, rumbo y altura). Cámara, capas y atmósfera se guardan en el navegador.
 * Los enlaces largos de antes se siguen leyendo.
 */

import { fromParts, toParts } from "../core/dates";
import { SAVABLE, type SavableKey, type SavedState } from "./state";

const SHORT: Partial<Record<SavableKey, string>> = { DateTime: "date", WorldShape: "shape", ObserverLat: "lat", ObserverLong: "lng" };
/** La carta necesita cargar sus datos: no se restaura desde la URL. */
const SKIPPED: readonly SavableKey[] = ["ChartMode", "ChartProfileId"];
/** Parámetros de entrada que, una vez leídos, quedan dichos por los demás. */
const ONE_OFF = ["state", "fecha", "forma", "layer", "capa", "demo", "horizon", "horizonte", "height", "altura"];

const pad = (n: number, size = 2) => String(n).padStart(size, "0");

/** `AAAA-MM-DDTHH:MM`; fuera de los años de cuatro cifras, los días en crudo. */
function dateText(days: number): string {
  const p = toParts(days);
  if (p.year < 1000 || p.year > 9999) return String(Number(days.toFixed(5)));
  return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

function dateValue(text: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(text);
  if (m) return fromParts(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 12), Number(m[5] ?? 0));
  const days = Number(text);
  return text !== "" && Number.isFinite(days) ? days : undefined;
}

/** Lo que va en la URL; el resto es de cada navegador. */
const SHARED: readonly SavableKey[] = ["DateTime", "WorldShape", "ObserverLat", "ObserverLong", "WalkMode", "WalkHeading", "WalkAltitude"];

const short = (n: number) => String(Number(n.toFixed(4)));

function differs(key: SavableKey, value: SavedState[SavableKey], base: SavedState[SavableKey]): boolean {
  if (typeof value !== "number") return value !== base;
  return !(Math.abs(value - (base as number)) < (key === "DateTime" ? 1 / 1440 : 1e-4));
}

/** La consulta corta, conservando lo que no es estado (idioma, por ejemplo). */
export function toQuery(current: SavedState, initial: SavedState, previous = ""): string {
  const params = new URLSearchParams(previous);
  for (const name of [...ONE_OFF, "at", "walk", ...SAVABLE.map((key) => SHORT[key] ?? key)]) params.delete(name);
  const changed = (key: SavableKey) => differs(key, current[key], initial[key]);
  if (changed("WorldShape")) params.set("shape", String(current.WorldShape));
  if (changed("DateTime")) params.set("date", dateText(current.DateTime as number));
  if (changed("ObserverLat") || changed("ObserverLong")) {
    params.set("at", `${short(current.ObserverLat as number)},${short(current.ObserverLong as number)}`);
  }
  if (current.WalkMode === true) {
    params.set("walk", `${short(current.WalkHeading as number)},${short(current.WalkAltitude as number)}`);
  }
  const query = params.toString().replace(/%3A/g, ":").replace(/%2C/g, ",");
  return query ? `?${query}` : "";
}

/** Lo que se guarda en el navegador: lo cambiado que no va en la URL. */
export function toStored(current: SavedState, initial: SavedState): Partial<SavedState> {
  const out: Partial<SavedState> = {};
  for (const key of SAVABLE) {
    if (SHARED.includes(key) || SKIPPED.includes(key)) continue;
    if (differs(key, current[key], initial[key])) out[key] = current[key];
  }
  return out;
}

/** Lo guardado, descartando lo que ya no exista o no sea de su tipo. */
export function fromStored(text: string | null, initial: SavedState): Partial<SavedState> {
  const out: Partial<SavedState> = {};
  let data: unknown;
  try {
    data = JSON.parse(text ?? "null");
  } catch {
    return out;
  }
  if (typeof data !== "object" || data === null) return out;
  for (const key of SAVABLE) {
    if (SHARED.includes(key) || SKIPPED.includes(key)) continue;
    const value = (data as Record<string, unknown>)[key];
    if (typeof value === typeof initial[key]) out[key] = value as SavedState[SavableKey];
  }
  return out;
}

/** `a,b` como dos números, o null. */
function pair(text: string | null): [number, number] | null {
  const parts = (text ?? "").split(",");
  if (parts.length !== 2 || parts.some((p) => p === "" || !Number.isFinite(Number(p)))) return null;
  return [Number(parts[0]), Number(parts[1])];
}

/** Las claves de estado que trae la consulta, con el tipo de su valor de partida. */
export function fromQuery(search: string, initial: SavedState): Partial<SavedState> {
  const params = new URLSearchParams(search);
  const out: Partial<SavedState> = {};
  for (const key of SAVABLE) {
    const text = params.get(SHORT[key] ?? key);
    if (text === null || SKIPPED.includes(key)) continue;
    const type = typeof initial[key];
    if (key === "DateTime") {
      const days = dateValue(text);
      if (days !== undefined) out[key] = days;
    } else if (type === "number") {
      if (text !== "" && Number.isFinite(Number(text))) out[key] = Number(text);
    } else if (type === "boolean") out[key] = text === "1" || text === "true";
    else out[key] = text;
  }
  const at = pair(params.get("at"));
  if (at) [out.ObserverLat, out.ObserverLong] = at;
  const walk = pair(params.get("walk"));
  if (walk) {
    out.WalkMode = true;
    [out.WalkHeading, out.WalkAltitude] = walk;
  }
  return out;
}
