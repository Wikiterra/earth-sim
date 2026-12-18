/**
 * url-state.ts — el estado guardable en la URL: solo lo que difiere del de
 * partida, con nombres cortos para fecha, forma y observador.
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

/** La consulta nueva, conservando lo que no es estado (idioma, por ejemplo). */
export function toQuery(current: SavedState, initial: SavedState, previous = ""): string {
  const params = new URLSearchParams(previous);
  for (const name of ONE_OFF) params.delete(name);
  for (const key of SAVABLE) {
    const name = SHORT[key] ?? key;
    params.delete(name);
    if (SKIPPED.includes(key)) continue;
    const value = current[key];
    const text =
      key === "DateTime"
        ? dateText(value as number)
        : typeof value === "number"
          ? String(Number(value.toFixed(4)))
          : typeof value === "boolean"
            ? value
              ? "1"
              : "0"
            : value;
    const base = initial[key];
    const same = typeof value === "number" ? Math.abs(value - (base as number)) < (key === "DateTime" ? 1 / 1440 : 1e-4) : value === base;
    if (!same) params.set(name, text);
  }
  const query = params.toString().replace(/%3A/g, ":");
  return query ? `?${query}` : "";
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
  return out;
}
