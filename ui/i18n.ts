/**
 * i18n.ts — i18n mínimo con las mismas fuentes CSV que Godot.
 *
 * Cada CSV declara en su cabecera qué idiomas trae (`keys,es,en` en los
 * heredados de Godot, `keys,de` en el alemán, que va aparte para que
 * `sync:godot` no lo borre). Se resuelven por clave; si falta una traducción se
 * cae al inglés y, si la clave no existe, se enseña la clave, que es lo que hace
 * visible un hueco en vez de esconderlo.
 */

export const LANGUAGES = ["es", "en", "de"] as const;
export type Language = (typeof LANGUAGES)[number];
export type Entry = Partial<Record<Language, string>>;

const isLanguage = (x: unknown): x is Language => (LANGUAGES as readonly unknown[]).includes(x);

export interface I18n {
  t(key: string): string;
  language: Language;
  setLanguage(language: Language): void;
  /** Pinta ahora y vuelve a pintar en cada cambio de idioma o de unidades. */
  paint(fn: () => void): void;
  repaint(): void;
}

/** Parser CSV con comillas dobles y comas dentro de comillas. */
export function parseCsv(text: string): Array<Array<string>> {
  const rows: Array<Array<string>> = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((f) => f.length > 1 && !f[0]?.startsWith("#"));
}

/** Tabla clave → textos por idioma, juntando todos los CSV. */
export function textTable(i18n: string[]): Map<string, Entry> {
  const table = new Map<string, Entry>();
  for (const text of i18n) {
    const [header, ...rows] = parseCsv(text);
    for (const row of rows) {
      const key = row[0];
      if (!key) continue;
      const entry = table.get(key) ?? {};
      header?.forEach((language, i) => {
        if (isLanguage(language)) entry[language] = row[i] ?? "";
      });
      table.set(key, entry);
    }
  }
  return table;
}

const LANGUAGE_KEY = "earthsim:language";

/** `?lang=` manda; después, lo que eligió el usuario; por último, el navegador. */
export function initialLanguage(query: string, browserLang: string): Language {
  const requested = new URLSearchParams(query).get("lang");
  if (isLanguage(requested)) return requested;
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch {
    /* sin almacenamiento: decide el navegador */
  }
  const base = browserLang.toLowerCase().slice(0, 2);
  return isLanguage(base) ? base : "en";
}

export function saveLanguage(language: Language): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    /* sin almacenamiento: solo dura la visita */
  }
}

/** Crea el traductor. */
export function createI18n(table: Map<string, Entry>, language: Language = "es"): I18n {
  let current = language;
  const painters: Array<() => void> = [];
  const repaint = () => {
    for (const fn of painters) fn();
  };
  return {
    get language() {
      return current;
    },
    t(key: string) {
      const row = table.get(key);
      if (!row) return key;
      return row[current] || row.en || row.es || key;
    },
    setLanguage(updated: Language) {
      current = updated;
      repaint();
    },
    paint(fn: () => void) {
      painters.push(fn);
      fn();
    },
    repaint,
  };
}
