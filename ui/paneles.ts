/**
 * paneles.ts — carta, parámetros y tutorial ocupan el mismo sitio: solo uno a la
 * vez, entre la barra y el pie, y Esc cierra el que esté abierto.
 */

const abiertos = new Set<HTMLElement>();

export interface Hoja {
  alternar(): void;
  abrir(): void;
  cerrar(): void;
  abierto(): boolean;
}

/** Convierte un elemento en panel exclusivo. */
export function crearHoja(panel: HTMLElement, alCambiar: (abierto: boolean) => void = () => {}): Hoja {
  panel.classList.add("hoja");
  panel.hidden = true;
  abiertos.add(panel);
  const poner = (abierto: boolean) => {
    if (panel.hidden !== abierto) return;
    if (abierto) {
      for (const otro of abiertos) if (otro !== panel) otro.dispatchEvent(new Event("cerrar-hoja"));
    }
    panel.hidden = !abierto;
    alCambiar(abierto);
  };
  panel.addEventListener("cerrar-hoja", () => poner(false));
  window.addEventListener("keydown", (ev) => {
    if (ev.code !== "Escape" || panel.hidden || ev.defaultPrevented) return;
    poner(false);
  });
  return {
    alternar: () => poner(panel.hidden === true),
    abrir: () => poner(true),
    cerrar: () => poner(false),
    abierto: () => !panel.hidden,
  };
}

/** Publica el alto de la barra y del pie, para que los paneles no los pisen. */
export function medirMarco(barra: HTMLElement, pie: HTMLElement): void {
  const observador = new ResizeObserver(() => {
    const raiz = document.documentElement.style;
    raiz.setProperty("--alto-barra", `${barra.offsetHeight}px`);
    raiz.setProperty("--alto-pie", `${pie.offsetHeight}px`);
  });
  observador.observe(barra);
  observador.observe(pie);
}
