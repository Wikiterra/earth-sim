/**
 * zone.ts — la zona horaria elegida para ver y escribir la hora. Solo es una
 * preferencia de la persona (se guarda en el navegador): ni la URL ni el estado
 * del simulador la llevan, así un enlace compartido abre el mismo instante UTC.
 */

import { LOCAL_ZONE, NAMED_ZONES, UTC_ZONE } from "../core/zones";

const KEY = "earthsim:zone";

/** Zonas que ofrece el selector. Los desfases fijos guardados de antes vuelven a UTC. */
const offered = (id: string) => id === UTC_ZONE || id === LOCAL_ZONE || NAMED_ZONES.includes(id);

function stored(): string {
  try {
    const value = localStorage.getItem(KEY);
    return value !== null && offered(value) ? value : UTC_ZONE;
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
    if (!offered(id) || id === current) return;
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
