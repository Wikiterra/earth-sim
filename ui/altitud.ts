/**
 * altitud.ts — barra vertical de altura para Explorar (port de
 * `earth-sim-godot/ui/altitude_slider.gd`).
 *
 * Existe porque el vuelo libre solo tenía teclas (E/Q): en tableta o móvil no
 * había forma de subir o bajar. Arriba sube, abajo baja al suelo, de 0 a 12 km
 * con escala logarítmica (`core/caminante.ts`). Va aparte del paseo y del zoom
 * para no robar gestos que ya funcionan.
 */

import { alturaDesdeFraccion, fraccionDesdeAltura, MAX_ALTITUDE_M, MIN_ALTITUDE_M } from "../core/caminante";
import { M_POR_PIE, textoAltura, type Sistema } from "../core/unidades";
import type { Estado } from "../sim/estado";
import { nodo } from "./dom";
import type { Preferencias } from "./preferencias";
import type { Textos } from "./textos";

const TRACK = 6;
const ALTO_PISTA = 240;

/** Alturas rotuladas junto a la barra, en metros. */
const MARCAS: Record<Sistema, ReadonlyArray<readonly [number, string]>> = {
  metrico: [
    [0, "0"],
    [10, "10 m"],
    [100, "100 m"],
    [1000, "1 km"],
    [12_000, "12 km"],
  ],
  imperial: [
    [0, "0"],
    [30 * M_POR_PIE, "30 ft"],
    [300 * M_POR_PIE, "300 ft"],
    [3000 * M_POR_PIE, "3k ft"],
    [12_000, "39k ft"],
  ],
};

export function crearAltitud(
  raiz: HTMLElement,
  estado: Estado,
  textos: Textos,
  preferencias: Preferencias,
): { actualizar(): void } {
  const caja = document.createElement("div");
  caja.className = "altitud";
  caja.hidden = true;
  caja.setAttribute("role", "group");
  textos.pintar(() => caja.setAttribute("aria-label", textos.t("web.altitude")));

  const valor = document.createElement("output");
  valor.className = "altitud-valor";
  const pista = document.createElement("div");
  pista.className = "altitud-pista";
  pista.tabIndex = 0;
  pista.setAttribute("role", "slider");
  textos.pintar(() => {
    pista.setAttribute("aria-label", textos.t("web.altitude"));
    pista.title = textos.t("web.altitude");
  });
  pista.setAttribute("aria-valuemin", String(MIN_ALTITUDE_M));
  pista.setAttribute("aria-valuemax", String(MAX_ALTITUDE_M));
  const pomo = document.createElement("span");
  pomo.className = "altitud-pomo";
  const escala = nodo("div", "altitud-escala");
  escala.setAttribute("aria-hidden", "true");
  pista.append(escala, pomo);
  caja.append(valor, pista);
  /** Posición vertical en la pista de una altura. */
  const arriba = (metros: number) => `${TRACK + (1 - fraccionDesdeAltura(metros)) * (ALTO_PISTA - 2 * TRACK)}px`;
  raiz.append(caja);

  const ponerDesdeY = (clientY: number) => {
    const r = pista.getBoundingClientRect();
    const t = 1 - Math.min(Math.max((clientY - r.top - TRACK) / Math.max(r.height - 2 * TRACK, 1), 0), 1);
    estado.WalkAltitude = alturaDesdeFraccion(t);
    estado.update();
  };

  let arrastrando = false;
  pista.addEventListener("pointerdown", (ev) => {
    arrastrando = true;
    pista.setPointerCapture(ev.pointerId);
    ponerDesdeY(ev.clientY);
    ev.preventDefault();
  });
  pista.addEventListener("pointermove", (ev) => {
    if (arrastrando) ponerDesdeY(ev.clientY);
  });
  const soltar = (ev: PointerEvent) => {
    arrastrando = false;
    if (pista.hasPointerCapture(ev.pointerId)) pista.releasePointerCapture(ev.pointerId);
  };
  pista.addEventListener("pointerup", soltar);
  pista.addEventListener("pointercancel", soltar);
  pista.addEventListener("keydown", (ev) => {
    if (ev.code === "ArrowUp" || ev.code === "ArrowDown" || ev.code === "PageUp" || ev.code === "PageDown") {
      ev.preventDefault();
      // Los pasos son de la barra, no en metros: finos abajo y largos arriba.
      const paso = ev.code === "PageUp" || ev.code === "PageDown" ? 0.1 : 0.01;
      const signo = ev.code === "ArrowUp" || ev.code === "PageUp" ? 1 : -1;
      estado.WalkAltitude = alturaDesdeFraccion(fraccionDesdeAltura(estado.WalkAltitude) + signo * paso);
      estado.update();
    }
  });

  const actualizar = () => {
    caja.hidden = !estado.WalkMode;
    if (!estado.WalkMode) return;
    const texto = textoAltura(estado.WalkAltitude, preferencias.unidades);
    valor.textContent = texto;
    pomo.style.top = arriba(estado.WalkAltitude);
    pista.setAttribute("aria-valuenow", String(Math.round(estado.WalkAltitude)));
    pista.setAttribute("aria-valuetext", texto);
    if (escala.dataset.sistema !== preferencias.unidades) {
      escala.dataset.sistema = preferencias.unidades;
      escala.replaceChildren(
        ...MARCAS[preferencias.unidades].map(([metros, rotulo]) => {
          const marca = nodo("span");
          marca.textContent = rotulo;
          marca.style.top = arriba(metros);
          return marca;
        }),
      );
    }
  };
  estado.on(actualizar);
  textos.pintar(actualizar);
  actualizar();
  return { actualizar };
}
