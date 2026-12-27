/**
 * full-map.ts — el mapa entero a pantalla completa, desde el minimapa. Tocar un
 * punto lleva allí al personaje y cierra el mapa. Se abre entero; con «+» llena
 * la pantalla y se recorre deslizando.
 */

import { clampLat, wrapLng } from "../core/world-geometry";
import type { SimState } from "../sim/state";
import { mapImage } from "../world/sky";
import { button, node, panelHeader } from "./dom";
import type { I18n } from "./i18n";
import { createSheet } from "./panels";

export function createFullMap(root: HTMLElement, state: SimState, i18n: I18n): () => void {
  const panel = node("section", "full-map");
  const { head, close } = panelHeader(i18n, "map_full", () => sheet.close());
  const zoom = button("+");
  zoom.className = "close";
  close.before(zoom);
  const view = node("div", "full-map-view");
  const map = node("div", "full-map-map");
  const canvas = node("canvas");
  const mark = node("div", "full-map-mark");
  map.append(canvas, mark);
  view.append(map);
  panel.append(head, view);
  root.append(panel);

  let opener: Element | null = null;
  let filled = false;
  const u = () => (state.ObserverLong + 180) / 360;
  const v = () => (90 - state.ObserverLat) / 180;
  const layout = () => {
    const w = view.clientWidth;
    const h = view.clientHeight;
    const width = filled ? Math.max(w, h * 2) * 1.5 : Math.min(w, h * 2);
    map.style.width = `${width}px`;
    map.style.height = `${width / 2}px`;
    mark.style.left = `${u() * 100}%`;
    mark.style.top = `${v() * 100}%`;
    mark.style.rotate = `${state.WalkHeading}deg`;
    view.scrollTo(u() * width - w / 2, (v() * width) / 2 - h / 2);
    zoom.textContent = filled ? "−" : "+";
    zoom.setAttribute("aria-label", i18n.t(filled ? "web.zoom_out" : "web.zoom_in"));
  };
  const sheet = createSheet(panel, (open) => {
    if (open) {
      const source = mapImage();
      if (source) {
        canvas.width = source.width;
        canvas.height = source.height;
        canvas.getContext("2d")?.drawImage(source, 0, 0);
      }
      opener = document.activeElement;
      filled = false;
      layout();
      close.focus();
    } else {
      // El mapa entero ocupa memoria: se suelta al cerrar.
      canvas.width = canvas.height = 0;
      if (opener instanceof HTMLElement) opener.focus();
    }
  });
  zoom.addEventListener("click", () => {
    filled = !filled;
    layout();
  });
  canvas.addEventListener("click", (ev) => {
    const r = canvas.getBoundingClientRect();
    state.ObserverLat = clampLat(90 - ((ev.clientY - r.top) / r.height) * 180);
    state.ObserverLong = wrapLng(((ev.clientX - r.left) / r.width) * 360 - 180);
    sheet.close();
    state.update();
  });
  window.addEventListener("resize", () => {
    if (sheet.isOpen()) layout();
  });
  state.on(() => {
    if (!state.WalkMode) sheet.close();
  });
  return sheet.openSheet;
}
