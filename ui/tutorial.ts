/**
 * tutorial.ts — el tutorial de la interfaz, de arriba abajo.
 *
 * Los textos son los de Godot (`tut_*` en `i18n/ui.csv`). `SECCIONES` es la
 * única lista de qué se explica y en qué orden; un test comprueba que cada clave
 * existe en español e inglés.
 */

import type { Textos } from "./textos";

export interface Tutorial {
  alternar(): void;
  abrir(): void;
  cerrar(): void;
  abierto(): boolean;
}

/** Sección → apartados. Cada apartado usa `tut_<id>` y `tut_<id>_text`. */
export const SECCIONES: ReadonlyArray<{ clave: string; apartados: readonly string[] }> = [
  { clave: "tut_sec_top", apartados: ["tut_top_play", "tut_top_demos", "tut_top_date"] },
  { clave: "tut_sec_view", apartados: ["tut_view_rotate", "tut_view_zoom", "tut_view_position", "tut_view_poles"] },
  {
    clave: "tut_sec_strips",
    apartados: ["tut_strip_moon", "tut_strip_sunmoon", "tut_strip_obs", "tut_strip_dims", "tut_strip_horizon"],
  },
  { clave: "tut_sec_timeline", apartados: ["tut_time_mode", "tut_time_slider"] },
  {
    clave: "tut_sec_footer",
    apartados: ["tut_footer_layers", "tut_footer_bodies", "tut_footer_walk", "tut_footer_shape", "tut_footer_params"],
  },
  { clave: "tut_sec_keys", apartados: ["tut_key_space", "tut_key_h", "tut_key_esc", "tut_key_walk"] },
];

export function crearTutorial(raiz: HTMLElement, textos: Textos): Tutorial {
  const panel = document.createElement("section");
  panel.className = "panel-tutorial";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  textos.pintar(() => panel.setAttribute("aria-label", textos.t("tut_title")));

  const cabeza = document.createElement("div");
  cabeza.className = "panel-cabeza";
  const titulos = document.createElement("div");
  const h2 = document.createElement("h2");
  const sub = document.createElement("p");
  sub.className = "tutorial-sub";
  titulos.append(h2, sub);
  const cerrarBoton = document.createElement("button");
  cerrarBoton.type = "button";
  cabeza.append(titulos, cerrarBoton);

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
    h2.textContent = textos.t("tut_title");
    sub.textContent = textos.t("tut_subtitle");
    cerrarBoton.textContent = textos.t("tut_close");
    pie.textContent = textos.t("tut_close_hint");
  });

  panel.append(cabeza, cuerpo, pie);
  raiz.append(panel);

  const abrir = () => {
    panel.hidden = false;
    cerrarBoton.focus();
  };
  const cerrar = () => {
    panel.hidden = true;
  };
  cerrarBoton.addEventListener("click", cerrar);

  window.addEventListener("keydown", (ev) => {
    const destino = ev.target;
    if (destino instanceof HTMLInputElement || destino instanceof HTMLTextAreaElement) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === "KeyH") {
      if (panel.hidden) abrir();
      else cerrar();
    } else if (ev.code === "Escape" && !panel.hidden) {
      cerrar();
    }
  });

  return {
    alternar: () => (panel.hidden ? abrir() : cerrar()),
    abrir,
    cerrar,
    abierto: () => !panel.hidden,
  };
}
