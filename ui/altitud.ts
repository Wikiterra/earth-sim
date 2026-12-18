/**
 * altitud.ts — barra vertical de altura para Explorar (port de
 * `earth-sim-godot/ui/altitude_slider.gd`).
 *
 * Existe porque el vuelo libre solo tenía teclas (E/Q): en tableta o móvil no
 * había forma de subir o bajar. Arriba sube, abajo baja al suelo; la escala es
 * cuadrática (`core/caminante.ts`). Va aparte del paseo y del zoom para no
 * robar gestos que ya funcionan.
 */

import { alturaDesdeFraccion, EYE_HEIGHT_M, fraccionDesdeAltura, MAX_ALTITUDE_M } from "../core/caminante";
import type { Estado } from "../sim/estado";
import type { Textos } from "./textos";

const TRACK = 6;

export function crearAltitud(raiz: HTMLElement, estado: Estado, textos: Textos): { actualizar(): void } {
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
  pista.setAttribute("aria-valuemin", String(Math.round(EYE_HEIGHT_M)));
  pista.setAttribute("aria-valuemax", String(MAX_ALTITUDE_M));
  const pomo = document.createElement("span");
  pomo.className = "altitud-pomo";
  pista.append(pomo);
  caja.append(valor, pista);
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
      const paso = ev.code === "PageUp" || ev.code === "PageDown" ? 50 : 5;
      const signo = ev.code === "ArrowUp" || ev.code === "PageUp" ? 1 : -1;
      estado.WalkAltitude = Math.min(Math.max(estado.WalkAltitude + signo * paso, EYE_HEIGHT_M), MAX_ALTITUDE_M);
      estado.update();
    }
  });

  const actualizar = () => {
    caja.hidden = !estado.WalkMode;
    if (!estado.WalkMode) return;
    const fraccion = fraccionDesdeAltura(estado.WalkAltitude);
    valor.textContent = `${Math.round(estado.WalkAltitude)} m`;
    pomo.style.top = `${TRACK + (1 - fraccion) * (240 - 2 * TRACK)}px`;
    pista.setAttribute("aria-valuenow", String(Math.round(estado.WalkAltitude)));
  };
  estado.on(actualizar);
  textos.pintar(actualizar);
  actualizar();
  return { actualizar };
}
