/**
 * compact.ts — la interfaz mínima del móvil (vertical y apaisado): arriba, sin
 * barra, la fecha y el menú; abajo reproducir, deslizador y ciclo. En Explorar
 * la fecha también pasa al menú y queda solo la escena con sus mandos. No
 * duplica nada: mueve las mismas piezas y las devuelve a su sitio en pantallas
 * grandes.
 */

import { toParts } from "../core/dates";
import { toZoneDate, zoneLabel } from "../core/zones";
import type { SimState } from "../sim/state";
import { zone } from "../sim/zone";
import { button, node, panelHeader } from "./dom";
import type { I18n } from "./i18n";
import { icon } from "./icons";
import { createSheet } from "./panels";

/** El complemento de la consulta de tablet y PC; la misma va en `compact.css`. */
const COMPACT = "(max-width: 720px), (max-height: 500px)";

export function createCompactLayout(root: HTMLElement, state: SimState, i18n: I18n): void {
  const find = (selector: string) => {
    const e = root.querySelector<HTMLElement>(selector);
    if (!e) throw new Error(`falta ${selector}`);
    return e;
  };
  const right = find(".topbar-side.right");
  const dateBar = find(".date-bar");
  const timeline = find(".timeline");
  const install = find(".install-entry");
  const horizonPanel = find(".horizon-panel");

  const panel = node("section", "compact-menu");
  const summary = button();
  summary.className = "date-summary";
  const menuButton = button("☰");
  menuButton.className = "menu-button";
  const sheet = createSheet(panel, (open) => menuButton.setAttribute("aria-expanded", String(open)));
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.addEventListener("click", sheet.toggle);
  const { head, close } = panelHeader(i18n, "menu", () => sheet.close());
  const leave = button();
  leave.className = "leave-walk";
  leave.addEventListener("click", () => {
    sheet.close();
    state.leaveExplore();
  });
  leave.innerHTML = icon("exit");
  const leaveText = node("span");
  leave.append(leaveText);
  i18n.paint(() => (leaveText.textContent = i18n.t("web.leave")));
  close.before(leave);
  panel.append(head);
  root.append(panel);
  right.append(summary, menuButton);

  // La fecha se despliega en sus campos al tocarla y se pliega al tocar fuera.
  const openDate = (open: boolean) => {
    dateBar.classList.toggle("open", open);
    summary.setAttribute("aria-expanded", String(open));
  };
  openDate(false);
  summary.addEventListener("click", () => openDate(!dateBar.classList.contains("open")));
  document.addEventListener("pointerdown", (ev) => {
    const target = ev.target as Node;
    if (!dateBar.contains(target) && !summary.contains(target)) openDate(false);
  });

  const paint = () => {
    const p = toParts(toZoneDate(state.DateTime, zone.id));
    const day = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const clock = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
    summary.textContent = `${day.format(Date.UTC(p.year, p.month - 1, p.day))} · ${clock} ${zoneLabel(zone.id, state.DateTime)} ▾`;
  };
  state.on(paint);
  zone.on(paint);
  i18n.paint(() => {
    paint();
    menuButton.setAttribute("aria-label", i18n.t("web.menu"));
  });

  // Cada pieza deja una marca donde estaba, para volver.
  const movable = (selector: string, to: HTMLElement) => {
    const piece = find(selector);
    const mark = document.createComment(selector);
    piece.before(mark);
    return (compact: boolean) => (compact ? to.append(piece) : mark.after(piece));
  };
  // El orden de la lista es el orden dentro de su destino.
  const moves = [
    movable(".install-entry", panel),
    movable(".demos", panel),
    movable(".dock", panel),
    movable(".map-style", panel),
    movable(".chart-chip", panel),
    movable(".play", timeline),
    movable(".clock-toggle", dateBar),
    movable(".today", dateBar),
  ];

  // Solo en Explorar, arriba del menú: la fecha, y la «Info del horizonte» en tercera persona.
  const moveDate = movable(".date-bar", panel);
  const moveHorizon = movable(".horizon-panel", panel);

  const media = window.matchMedia(COMPACT);
  let placed = "";
  const placeWalkPieces = () => {
    const date = media.matches && state.WalkMode;
    const horizon = date && !state.HorizonMode;
    const wanted = `${media.matches} ${date} ${horizon}`;
    if (placed === wanted) return;
    placed = wanted;
    // Primero lo que se cambia explorando; instalar, al final. En el mapa, instalar va arriba.
    moveHorizon(horizon);
    if (horizon) head.after(horizonPanel);
    moveDate(date);
    if (date) head.after(dateBar);
    if (media.matches) {
      if (date) panel.append(install);
      else head.after(install);
    }
    // El panel decide si se ve según dónde está.
    state.update();
  };
  const apply = () => {
    if (!media.matches) {
      sheet.close();
      openDate(false);
    }
    // Al volver se recorre al revés: las marcas vecinas quedan como estaban.
    for (const move of media.matches ? moves : [...moves].reverse()) move(media.matches);
    placeWalkPieces();
  };
  media.addEventListener("change", apply);
  if (media.matches) apply();

  // Al entrar a Explorar se cierran el menú y la fecha.
  let walking = false;
  state.on(() => {
    const entered = state.WalkMode && !walking;
    walking = state.WalkMode;
    if (entered) {
      sheet.close();
      openDate(false);
    }
    placeWalkPieces();
  });
  placeWalkPieces();
}
