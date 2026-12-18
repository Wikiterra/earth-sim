/**
 * preferencias.ts — unidades y escala de temperatura elegidas, guardadas en el
 * navegador. No son estado de la simulación: el estado sigue en SI.
 */

import { ESCALAS_TEMPERATURA, SISTEMAS, type EscalaTemperatura, type Sistema } from "../core/unidades";

export interface Preferencias {
  readonly unidades: Sistema;
  readonly temperatura: EscalaTemperatura;
  ponerUnidades(valor: Sistema): void;
  ponerTemperatura(valor: EscalaTemperatura): void;
}

const CLAVE_UNIDADES = "earthsim:unidades";
const CLAVE_TEMPERATURA = "earthsim:temperatura";

function leer<T extends string>(clave: string, validos: readonly T[], porDefecto: T): T {
  try {
    const valor = localStorage.getItem(clave) as T | null;
    return valor !== null && validos.includes(valor) ? valor : porDefecto;
  } catch {
    return porDefecto;
  }
}

function escribir(clave: string, valor: string): void {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: solo dura la visita */
  }
}

/** `alCambiar` repinta la interfaz. */
export function crearPreferencias(alCambiar: () => void): Preferencias {
  let unidades = leer<Sistema>(CLAVE_UNIDADES, SISTEMAS, "metrico");
  let temperatura = leer<EscalaTemperatura>(CLAVE_TEMPERATURA, ESCALAS_TEMPERATURA, "C");
  return {
    get unidades() {
      return unidades;
    },
    get temperatura() {
      return temperatura;
    },
    ponerUnidades(valor) {
      unidades = valor;
      escribir(CLAVE_UNIDADES, valor);
      alCambiar();
    },
    ponerTemperatura(valor) {
      temperatura = valor;
      escribir(CLAVE_TEMPERATURA, valor);
      alCambiar();
    },
  };
}
