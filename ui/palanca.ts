/**
 * palanca.ts — palanca táctil para andar en el modo Explorar.
 */

import type { Estado } from "../sim/estado";
import type { Textos } from "./textos";

/** De un desplazamiento en píxeles a (adelante, lateral), con módulo 1 como máximo. */
export function vectorPalanca(dx: number, dy: number, radio: number): { adelante: number; lateral: number } {
  const escala = 1 / Math.max(Math.hypot(dx, dy), radio);
  // En pantalla la y crece hacia abajo: empujar hacia arriba es avanzar.
  return { adelante: 0 - dy * escala, lateral: dx * escala };
}

export function crearPalanca(
  raiz: HTMLElement,
  estado: Estado,
  textos: Textos,
  empujar: (adelante: number, lateral: number) => void,
): void {
  const base = document.createElement("div");
  base.className = "palanca";
  base.setAttribute("role", "application");
  textos.pintar(() => base.setAttribute("aria-label", textos.t("web.stick")));
  const pomo = document.createElement("span");
  base.append(pomo);
  raiz.append(base);

  let puntero: number | null = null;
  const soltar = () => {
    puntero = null;
    pomo.style.transform = "";
    empujar(0, 0);
  };
  const mover = (ev: PointerEvent) => {
    if (ev.pointerId !== puntero) return;
    const caja = base.getBoundingClientRect();
    const radio = caja.width / 2;
    const v = vectorPalanca(ev.clientX - caja.left - radio, ev.clientY - caja.top - radio, radio);
    pomo.style.transform = `translate(${v.lateral * radio * 0.6}px, ${-v.adelante * radio * 0.6}px)`;
    empujar(v.adelante, v.lateral);
  };
  base.addEventListener("pointerdown", (ev) => {
    puntero = ev.pointerId;
    base.setPointerCapture(ev.pointerId);
    mover(ev);
  });
  base.addEventListener("pointermove", mover);
  base.addEventListener("pointerup", soltar);
  base.addEventListener("pointercancel", soltar);

  const pintar = () => {
    base.classList.toggle("activa", estado.WalkMode);
    // Al salir del paseo con el dedo puesto, que no siga andando al volver.
    if (!estado.WalkMode && puntero !== null) soltar();
  };
  estado.on(pintar);
  pintar();
}
