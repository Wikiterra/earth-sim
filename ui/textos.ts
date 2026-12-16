/**
 * textos.ts — i18n mínimo con las mismas fuentes CSV que Godot.
 *
 * `i18n/ui.csv` y `i18n/demo.csv` tienen `clave,"español","English"`. Se cargan
 * una vez y se resuelven por clave; si falta una traducción se enseña la clave,
 * que es lo que hace visible un hueco en vez de esconderlo.
 */

export type Idioma = "es" | "en";

export interface Textos {
  t(clave: string): string;
  idioma: Idioma;
  cambiar(idioma: Idioma): void;
  /** Pinta ahora y vuelve a pintar en cada cambio de idioma. */
  pintar(fn: () => void): void;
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

/** Tabla clave → {es, en} a partir de las filas del CSV. */
export function tablaTextos(textos: string[]): Map<string, { es: string; en: string }> {
  const tabla = new Map<string, { es: string; en: string }>();
  for (const texto of textos) {
    // La primera fila del CSV es la cabecera (`keys,es,en`), igual que en Godot.
    const filas = parseCsv(texto).slice(1);
    for (const fila of filas) {
      const clave = fila[0];
      if (!clave) continue;
      tabla.set(clave, { es: fila[1] ?? "", en: fila[2] ?? "" });
    }
  }
  return tabla;
}

const CLAVE_IDIOMA = "earthsim:idioma";

/** `?lang=` manda; después, lo que eligió el usuario; por último, el navegador. */
export function idiomaInicial(busqueda: string, navegador: string): Idioma {
  const pedido = new URLSearchParams(busqueda).get("lang");
  if (pedido === "es" || pedido === "en") return pedido;
  try {
    const guardado = localStorage.getItem(CLAVE_IDIOMA);
    if (guardado === "es" || guardado === "en") return guardado;
  } catch {
    /* sin almacenamiento: decide el navegador */
  }
  return navegador.toLowerCase().startsWith("es") ? "es" : "en";
}

export function guardarIdioma(idioma: Idioma): void {
  try {
    localStorage.setItem(CLAVE_IDIOMA, idioma);
  } catch {
    /* sin almacenamiento: solo dura la visita */
  }
}

/** Crea el traductor. */
export function crearTextos(tabla: Map<string, { es: string; en: string }>, idioma: Idioma = "es"): Textos {
  let actual = idioma;
  const pintores: Array<() => void> = [];
  return {
    get idioma() {
      return actual;
    },
    t(clave: string) {
      const fila = tabla.get(clave);
      if (!fila) return clave;
      return actual === "en" ? fila.en || fila.es : fila.es || fila.en;
    },
    cambiar(nuevo: Idioma) {
      actual = nuevo;
      for (const fn of pintores) fn();
    },
    pintar(fn: () => void) {
      pintores.push(fn);
      fn();
    },
  };
}
