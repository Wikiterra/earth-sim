/**
 * storage-migration.ts — lo guardado en el navegador con los nombres en español pasa a
 * los actuales, para no perder cartas ni preferencias.
 */

/** clave antigua → [clave actual, valores que también cambiaron de nombre] */
const KEYS: Record<string, [string, Record<string, string>?]> = {
  "earthsim:idioma": ["earthsim:language"],
  "earthsim:perfiles": ["earthsim:profiles"],
  "earthsim:tema": ["earthsim:theme", { claro: "light", oscuro: "dark" }],
  "earthsim:unidades": ["earthsim:units", { metrico: "metric" }],
  "earthsim:temperatura": ["earthsim:temperature"],
  "earthsim:vista-tiempo": ["earthsim:time-view", { hora: "hour", dia: "day", semana: "week", luna: "moon", anio: "year" }],
};

export function migrateStorage(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">): void {
  for (const [oldKey, [key, values]] of Object.entries(KEYS)) {
    const value = storage.getItem(oldKey);
    if (value === null) continue;
    if (storage.getItem(key) === null) storage.setItem(key, values?.[value] ?? value);
    storage.removeItem(oldKey);
  }
}
