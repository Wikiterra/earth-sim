/**
 * full-map.ts — el mapa entero a pantalla completa, desde el minimapa. Se
 * amplía con dos dedos, la rueda o los botones y se arrastra. El primer toque
 * marca un sitio y otro en la marca lleva allí: uno suelto no mueve a nadie.
 */

import { clampMap, mapPoint, mapWidth, panMap, zoomMap, type MapView } from "../core/map-view";
import { clampLat, wrapLng } from "../core/world-geometry";
import type { SimState } from "../sim/state";
import { mapImage } from "../world/sky";
import { button, node, panelHeader } from "./dom";
import type { I18n } from "./i18n";
import { createSheet } from "./panels";

/** Más allá de esto (px) es un arrastre, no un toque. */
const DRAG_PX = 8;
/** Radio (px) de la marca al volver a tocarla. */
const PIN_PX = 32;

export function createFullMap(root: HTMLElement, state: SimState, i18n: I18n): () => void {
  const panel = node("section", "full-map");
  const { head, close } = panelHeader(i18n, "map_full", () => sheet.close());
  const zoomOut = button("−");
  const zoomIn = button("+");
  i18n.paint(() => {
    zoomOut.setAttribute("aria-label", i18n.t("web.zoom_out"));
    zoomIn.setAttribute("aria-label", i18n.t("web.zoom_in"));
  });
  for (const b of [zoomOut, zoomIn]) b.className = "close";
  close.before(zoomOut, zoomIn);
  const frame = node("div", "full-map-view");
  const canvas = node("canvas");
  const mark = node("div", "full-map-mark");
  const pinMark = node("div", "full-map-pin");
  frame.append(canvas, mark, pinMark);
  panel.append(head, frame);
  root.append(panel);

  let view: MapView = { scale: 1, x: 0.5, y: 0.5 };
  let pin: { x: number; y: number } | null = null;
  let opener: Element | null = null;
  const size = () => [frame.clientWidth, frame.clientHeight] as const;
  /** Píxel de la ventana en el que cae un punto del mapa. */
  const toPixel = (x: number, y: number) => {
    const [w, h] = size();
    const width = mapWidth(view, w, h);
    return { x: w / 2 + (x - view.x) * width, y: h / 2 + ((y - view.y) * width) / 2 };
  };
  const place = (e: HTMLElement, x: number, y: number) => {
    const p = toPixel(x, y);
    e.style.transform = `translate(${p.x}px, ${p.y}px)`;
  };
  const paint = () => {
    const [w, h] = size();
    view = clampMap(view, w, h);
    canvas.style.width = `${mapWidth({ ...view, scale: 1 }, w, h)}px`;
    const corner = toPixel(0, 0);
    canvas.style.transform = `translate(${corner.x}px, ${corner.y}px) scale(${view.scale})`;
    place(mark, (state.ObserverLong + 180) / 360, (90 - state.ObserverLat) / 180);
    mark.style.transform += ` rotate(${state.WalkHeading}deg)`;
    pinMark.hidden = !pin;
    if (pin) place(pinMark, pin.x, pin.y);
  };
  const zoomBy = (factor: number, px?: number, py?: number) => {
    const [w, h] = size();
    view = zoomMap(view, w, h, factor, px ?? w / 2, py ?? h / 2);
    paint();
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
      view = { scale: 1, x: 0.5, y: 0.5 };
      pin = null;
      touches.clear();
      paint();
      close.focus();
    } else {
      // El mapa entero ocupa memoria: se suelta al cerrar.
      canvas.width = canvas.height = 0;
      if (opener instanceof HTMLElement) opener.focus();
    }
  });
  zoomOut.addEventListener("click", () => zoomBy(1 / 2));
  zoomIn.addEventListener("click", () => zoomBy(2));

  const tap = (px: number, py: number) => {
    const [w, h] = size();
    const old = pin && toPixel(pin.x, pin.y);
    if (pin && old && Math.hypot(old.x - px, old.y - py) <= PIN_PX) {
      state.ObserverLat = clampLat(90 - pin.y * 180);
      state.ObserverLong = wrapLng(pin.x * 360 - 180);
      sheet.close();
      state.update();
      return;
    }
    const p = mapPoint(view, w, h, px, py);
    pin = p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? p : null;
    paint();
  };

  // --- dedos y ratón ---
  const touches = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  const local = (ev: MouseEvent) => {
    const r = frame.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const summary = () => {
    const [a, b] = [...touches.values()];
    if (!a) return null;
    if (!b) return { x: a.x, y: a.y, spread: 0 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  frame.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    frame.setPointerCapture(ev.pointerId);
    if (touches.size === 0) travelled = 0;
    // Con dos dedos nunca es un toque.
    else travelled = Infinity;
    touches.set(ev.pointerId, local(ev));
  });
  frame.addEventListener("pointermove", (ev) => {
    const before = summary();
    if (!before || !touches.has(ev.pointerId)) return;
    touches.set(ev.pointerId, local(ev));
    const now = summary()!;
    travelled += Math.hypot(now.x - before.x, now.y - before.y);
    if (travelled <= DRAG_PX) return;
    const [w, h] = size();
    view = panMap(view, w, h, now.x - before.x, now.y - before.y);
    if (before.spread > 0 && now.spread > 0) view = zoomMap(view, w, h, now.spread / before.spread, now.x, now.y);
    paint();
  });
  frame.addEventListener("pointerup", (ev) => {
    if (!touches.delete(ev.pointerId) || touches.size > 0 || travelled > DRAG_PX) return;
    const p = local(ev);
    tap(p.x, p.y);
  });
  frame.addEventListener("pointercancel", (ev) => {
    touches.delete(ev.pointerId);
    travelled = Infinity;
  });
  frame.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const p = local(ev);
      zoomBy(Math.exp(-ev.deltaY * 0.002), p.x, p.y);
    },
    { passive: false },
  );

  window.addEventListener("resize", () => {
    if (sheet.isOpen()) paint();
  });
  state.on(() => {
    if (!state.WalkMode) sheet.close();
  });
  return sheet.openSheet;
}
