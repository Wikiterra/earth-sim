/**
 * textos.ts — i18n mínimo con las mismas fuentes CSV que Godot.
 *
 * Cada CSV declara en su cabecera qué idiomas trae (`keys,es,en` en los
 * heredados de Godot, `keys,de` en el alemán, que va aparte para que
 * `sync:godot` no lo borre). Se resuelven por clave; si falta una traducción se
 * cae al inglés y, si la clave no existe, se enseña la clave, que es lo que hace
 * visible un hueco en vez de esconderlo.
 */

export const IDIOMAS = ["es", "en", "de"] as const;
export type Idioma = (typeof IDIOMAS)[number];
export type Fila = Partial<Record<Idioma, string>>;

const esIdioma = (x: unknown): x is Idioma => (IDIOMAS as readonly unknown[]).includes(x);

export interface Textos {
  t(clave: string): string;
  idioma: Idioma;
  cambiar(idioma: Idioma): void;
  /** Pinta ahora y vuelve a pintar en cada cambio de idioma o de unidades. */
  pintar(fn: () => void): void;
  repintar(): void;
}

/** Parser CSV con comillas dobles y comas dentro de comillas. */
export function parseCsv(texto: string): Array<Array<string>> {
  const filas: Array<Array<string>> = [];
  let fila: string[] = [];
  let campo = "";
  let entreComillas = false;

  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i += 1;
      } else if (c === '"') {
        entreComillas = false;
      } else {
        campo += c;
      }
    } else if (c === '"') {
      entreComillas = true;
    } else if (c === ",") {
      fila.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i += 1;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = "";
    } else {
      campo += c;
    }
  }
  if (campo.length > 0 || fila.length > 0) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas.filter((f) => f.length > 1 && !f[0]?.startsWith("#"));
}

/** Tabla clave → textos por idioma, juntando todos los CSV. */
export function tablaTextos(textos: string[]): Map<string, Fila> {
  const tabla = new Map<string, Fila>();
  for (const texto of textos) {
    const [cabecera, ...filas] = parseCsv(texto);
    for (const fila of filas) {
      const clave = fila[0];
      if (!clave) continue;
      const entrada = tabla.get(clave) ?? {};
      cabecera?.forEach((idioma, i) => {
        if (esIdioma(idioma)) entrada[idioma] = fila[i] ?? "";
      });
      tabla.set(clave, entrada);
    }
  }
  return tabla;
}

const CLAVE_IDIOMA = "earthsim:idioma";

/** `?lang=` manda; después, lo que eligió el usuario; por último, el navegador. */
export function idiomaInicial(busqueda: string, navegador: string): Idioma {
  const pedido = new URLSearchParams(busqueda).get("lang");
  if (esIdioma(pedido)) return pedido;
  try {
    const guardado = localStorage.getItem(CLAVE_IDIOMA);
    if (esIdioma(guardado)) return guardado;
  } catch {
    /* sin almacenamiento: decide el navegador */
  }
  const base = navegador.toLowerCase().slice(0, 2);
  return esIdioma(base) ? base : "en";
}

export function guardarIdioma(idioma: Idioma): void {
  try {
    localStorage.setItem(CLAVE_IDIOMA, idioma);
  } catch {
    /* sin almacenamiento: solo dura la visita */
  }
}

/** Crea el traductor. */
export function crearTextos(tabla: Map<string, Fila>, idioma: Idioma = "es"): Textos {
  let actual = idioma;
  const pintores: Array<() => void> = [];
  const repintar = () => {
    for (const fn of pintores) fn();
  };
  return {
    get idioma() {
      return actual;
    },
    t(clave: string) {
      const fila = tabla.get(clave);
      if (!fila) return clave;
      return fila[actual] || fila.en || fila.es || clave;
    },
    cambiar(nuevo: Idioma) {
      actual = nuevo;
      repintar();
    },
    pintar(fn: () => void) {
      pintores.push(fn);
      fn();
    },
    repintar,
  };
}
