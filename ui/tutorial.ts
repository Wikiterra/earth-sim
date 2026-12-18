/**
 * tutorial.ts — el tutorial de la interfaz, de arriba abajo.
 *
 * `SECCIONES` es la única lista de qué se explica y en qué orden; un test
 * comprueba que cada clave existe en los tres idiomas.
 */

import { panelHeader } from "./dom";
import { createSheet, type Leaf } from "./panels";
import type { I18n } from "./i18n";

/** Sección → apartados. Cada apartado usa `web.tut_<id>` y `web.tut_<id>_text`. */
export const SECTIONS: ReadonlyArray<{ key: string; items: readonly string[] }> = [
  { key: "top", items: ["demos", "date", "card"] },
  { key: "view", items: ["rotate", "zoom"] },
  { key: "time", items: ["play", "views", "slider"] },
  { key: "dock", items: ["layers", "shape", "chart", "more"] },
  { key: "walk", items: ["explore", "altitude", "binoculars"] },
  { key: "keys", items: ["shortcuts"] },
].map(({ key, items }) => ({
  key: `web.tut_sec_${key}`,
  items: items.map((id) => `web.tut_${id}`),
}));

export function createTutorial(root: HTMLElement, i18n: I18n): Leaf {
  const panel = document.createElement("section");
  panel.className = "tutorial-panel";
  panel.setAttribute("role", "dialog");
  i18n.paint(() => panel.setAttribute("aria-label", i18n.t("tut_title")));

  const sheet = createSheet(panel, (isOpen) => {
    if (isOpen) close.focus();
  });
  const { head, heading, close } = panelHeader(i18n, null, () => sheet.close());
  const headings = document.createElement("div");
  const sub = document.createElement("p");
  sub.className = "tutorial-subtitle";
  headings.append(heading, sub);
  head.prepend(headings);

  const body = document.createElement("div");
  body.className = "tutorial-content";
  for (const section of SECTIONS) {
    const block = document.createElement("section");
    const h3 = document.createElement("h3");
    i18n.paint(() => (h3.textContent = i18n.t(section.key)));
    const list = document.createElement("dl");
    for (const id of section.items) {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      i18n.paint(() => {
        dt.textContent = i18n.t(id);
        dd.textContent = i18n.t(`${id}_text`);
      });
      list.append(dt, dd);
    }
    block.append(h3, list);
    body.append(block);
  }

  const footer = document.createElement("p");
  footer.className = "tutorial-footer";
  i18n.paint(() => {
    heading.textContent = i18n.t("tut_title");
    sub.textContent = i18n.t("tut_subtitle");
    footer.textContent = i18n.t("tut_close_hint");
  });

  panel.append(head, body, footer);
  root.append(panel);

  window.addEventListener("keydown", (ev) => {
    const target = ev.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === "KeyH") sheet.toggle();
  });

  return sheet;
}
