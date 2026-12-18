/**
 * dom.ts — piezas de DOM que comparten el HUD y los paneles.
 */

import type { I18n } from "./i18n";

export function node<K extends keyof HTMLElementTagNameMap>(kindOf: K, className = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(kindOf);
  if (className) e.className = className;
  return e;
}

export function button(text = "", title = ""): HTMLButtonElement {
  const b = node("button");
  b.type = "button";
  b.textContent = text;
  b.title = title;
  return b;
}

/** Texto (`web.<clave>`) y ayuda de un elemento, al día con el idioma. */
export function bindLabel(i18n: I18n, e: HTMLElement, key: string | null, help?: string): void {
  i18n.paint(() => {
    if (key) e.textContent = i18n.t(`web.${key}`);
    if (help) e.title = i18n.t(`web.${help}`);
  });
}

/** Grupo de opciones excluyentes; `markActive` pone la vigente. */
export function segmented<T extends string>(
  options: ReadonlyArray<T>,
  onPick: (value: T) => void,
): { box: HTMLElement; buttons: Record<T, HTMLButtonElement>; markActive(value: T): void } {
  const box = node("div", "segmented");
  box.setAttribute("role", "group");
  const buttons = {} as Record<T, HTMLButtonElement>;
  for (const value of options) {
    const b = button();
    b.addEventListener("click", () => onPick(value));
    buttons[value] = b;
    box.append(b);
  }
  return {
    box,
    buttons,
    markActive(value: T) {
      for (const v of options) buttons[v].setAttribute("aria-pressed", String(v === value));
    },
  };
}

/** Cabecera de un panel: título y botón de cerrar. */
export function panelHeader(
  i18n: I18n,
  title: string | null,
  onClose: () => void,
): { head: HTMLElement; heading: HTMLHeadingElement; close: HTMLButtonElement } {
  const head = node("div", "panel-header");
  const heading = node("h2");
  if (title) bindLabel(i18n, heading, title);
  const close = button("✕");
  close.className = "close";
  i18n.paint(() => {
    close.title = i18n.t("web.close");
    close.setAttribute("aria-label", i18n.t("web.close"));
  });
  close.addEventListener("click", onClose);
  head.append(heading, close);
  return { head, heading, close };
}

const HOLD_DELAY_MS = 400;
const HOLD_EVERY_MS = 120;

/** Un toque actúa una vez; mantener pulsado, repite. */
export function holdButton(b: HTMLButtonElement, action: () => void): void {
  let delay = 0;
  let repeat = 0;
  const stop = () => {
    window.clearTimeout(delay);
    window.clearInterval(repeat);
  };
  b.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    action();
    delay = window.setTimeout(() => (repeat = window.setInterval(action, HOLD_EVERY_MS)), HOLD_DELAY_MS);
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel", "blur"]) b.addEventListener(type, stop);
  // El clic del puntero ya se atendió al pulsar; el del teclado no tiene `detail`.
  b.addEventListener("click", (ev) => {
    if (ev.detail === 0) action();
  });
}
