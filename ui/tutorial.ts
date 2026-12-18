/**
 * tutorial.ts — el tutorial de la interfaz, de arriba abajo.
 *
 * `SECCIONES` es la única lista de qué se explica y en qué orden; un test
 * comprueba que cada clave existe en los tres idiomas.
 */

import { cabezaPanel } from "./dom";
import { crearHoja, type Hoja } from "./paneles";
import type { Textos } from "./textos";

/** Sección → apartados. Cada apartado usa `web.tut_<id>` y `web.tut_<id>_text`. */
export const SECCIONES: ReadonlyArray<{ clave: string; apartados: readonly string[] }> = [
  { clave: "top", apartados: ["demos", "date", "card"] },
  { clave: "view", apartados: ["rotate", "zoom"] },
  { clave: "time", apartados: ["play", "views", "slider"] },
  { clave: "dock", apartados: ["layers", "shape", "chart", "more"] },
  { clave: "walk", apartados: ["explore", "altitude", "binoculars"] },
  { clave: "keys", apartados: ["shortcuts"] },
].map(({ clave, apartados }) => ({
  clave: `web.tut_sec_${clave}`,
  apartados: apartados.map((id) => `web.tut_${id}`),
}));

export function crearTutorial(raiz: HTMLElement, textos: Textos): Hoja {
  const panel = document.createElement("section");
  panel.className = "panel-tutorial";
  panel.setAttribute("role", "dialog");
  textos.pintar(() => panel.setAttribute("aria-label", textos.t("tut_title")));

  const hoja = crearHoja(panel, (abierto) => {
    if (abierto) cerrar.focus();
  });
  const { cabeza, encabezado, cerrar } = cabezaPanel(textos, null, () => hoja.cerrar());
  const titulos = document.createElement("div");
  const sub = document.createElement("p");
  sub.className = "tutorial-sub";
  titulos.append(encabezado, sub);
  cabeza.prepend(titulos);

  const cuerpo = document.createElement("div");
  cuerpo.className = "cuerpo-tutorial";
  for (const seccion of SECCIONES) {
    const bloque = document.createElement("section");
    const h3 = document.createElement("h3");
    textos.pintar(() => (h3.textContent = textos.t(seccion.clave)));
    const lista = document.createElement("dl");
    for (const id of seccion.apartados) {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      textos.pintar(() => {
        dt.textContent = textos.t(id);
        dd.textContent = textos.t(`${id}_text`);
      });
      lista.append(dt, dd);
    }
    bloque.append(h3, lista);
    cuerpo.append(bloque);
  }

  const pie = document.createElement("p");
  pie.className = "tutorial-pie";
  textos.pintar(() => {
    encabezado.textContent = textos.t("tut_title");
    sub.textContent = textos.t("tut_subtitle");
    pie.textContent = textos.t("tut_close_hint");
  });

  panel.append(cabeza, cuerpo, pie);
  raiz.append(panel);

  window.addEventListener("keydown", (ev) => {
    const destino = ev.target;
    if (destino instanceof HTMLInputElement || destino instanceof HTMLTextAreaElement) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === "KeyH") hoja.alternar();
  });

  return hoja;
}
