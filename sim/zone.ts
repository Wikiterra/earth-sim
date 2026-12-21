/**
 * zone.ts — la zona horaria elegida para ver y escribir la hora. Solo es una
 * preferencia de la persona (se guarda en el navegador): ni la URL ni el estado
 * del simulador la llevan, así un enlace compartido abre el mismo instante UTC.
 */

import { isZone, UTC_ZONE } from "../core/zones";

const KEY = "earthsim:zone";

function stored(): string {
  try {
    const value = localStorage.getItem(KEY);
    return value !== null && isZone(value) ? value : UTC_ZONE;
  } catch {
    return UTC_ZONE;
  }
}

let current = stored();
const listeners = new Set<() => void>();

export const zone = {
  get id(): string {
    return current;
  },
  set(id: string): void {
    if (!isZone(id) || id === current) return;
    current = id;
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* sin almacenamiento: solo dura la visita */
    }
    for (const listener of listeners) listener();
  },
  on(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
