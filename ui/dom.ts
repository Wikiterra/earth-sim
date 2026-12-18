/**
 * dom.ts — piezas de DOM que comparten el HUD y los paneles.
 */

import type { Textos } from "./textos";

export function nodo<K extends keyof HTMLElementTagNameMap>(tipo: K, clase = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tipo);
  if (clase) e.className = clase;
  return e;
}

export function boton(texto = "", titulo = ""): HTMLButtonElement {
  const b = nodo("button");
  b.type = "button";
  b.textContent = texto;
  b.title = titulo;
  return b;
}

/** Texto (`web.<clave>`) y ayuda de un elemento, al día con el idioma. */
export function rotular(textos: Textos, e: HTMLElement, clave: string | null, ayuda?: string): void {
  textos.pintar(() => {
    if (clave) e.textContent = textos.t(`web.${clave}`);
    if (ayuda) e.title = textos.t(`web.${ayuda}`);
  });
}

/** Grupo de opciones excluyentes; `marcar` pone la vigente. */
export function segmentado<T extends string>(
  opciones: ReadonlyArray<T>,
  alElegir: (valor: T) => void,
): { caja: HTMLElement; botones: Record<T, HTMLButtonElement>; marcar(valor: T): void } {
  const caja = nodo("div", "segmentado");
  caja.setAttribute("role", "group");
  const botones = {} as Record<T, HTMLButtonElement>;
  for (const valor of opciones) {
    const b = boton();
    b.addEventListener("click", () => alElegir(valor));
    botones[valor] = b;
    caja.append(b);
  }
  return {
    caja,
    botones,
    marcar(valor: T) {
      for (const v of opciones) botones[v].setAttribute("aria-pressed", String(v === valor));
    },
  };
}

/** Cabecera de un panel: título y botón de cerrar. */
export function cabezaPanel(
  textos: Textos,
  titulo: string | null,
  alCerrar: () => void,
): { cabeza: HTMLElement; encabezado: HTMLHeadingElement; cerrar: HTMLButtonElement } {
  const cabeza = nodo("div", "panel-cabeza");
  const encabezado = nodo("h2");
  if (titulo) rotular(textos, encabezado, titulo);
  const cerrar = boton("✕");
  cerrar.className = "cerrar";
  textos.pintar(() => {
    cerrar.title = textos.t("web.close");
    cerrar.setAttribute("aria-label", textos.t("web.close"));
  });
  cerrar.addEventListener("click", alCerrar);
  cabeza.append(encabezado, cerrar);
  return { cabeza, encabezado, cerrar };
}
