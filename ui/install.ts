/**
 * install.ts — la app como aplicación instalable: registra el trabajador de
 * servicio y ofrece «Instalar». Si el navegador no abre su propio aviso (iPhone,
 * Firefox…), en táctil se dice cómo hacerlo a mano.
 */

import { button, node } from "./dom";
import type { I18n } from "./i18n";

/** El aviso de instalación de Chromium; no está en los tipos del DOM. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

let deferred: InstallPrompt | null = null;
const listeners: (() => void)[] = [];

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferred = event as InstallPrompt;
  for (const paint of listeners) paint();
});
window.addEventListener("appinstalled", () => {
  deferred = null;
  for (const paint of listeners) paint();
});

/** Solo en la versión publicada: en desarrollo la caché estorbaría. */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    void (async () => {
      await navigator.serviceWorker.register("./sw.js");
      const { active } = await navigator.serviceWorker.ready;
      // Tras una actualización el trabajador activo cambia: se le manda al que manda ahora.
      const precache = (urls: string[]) => (navigator.serviceWorker.controller ?? active)?.postMessage({ precache: urls });
      precache([location.origin + location.pathname]);
      // Lo ya pedido y lo que se pida después: el terreno llega más tarde.
      new PerformanceObserver((list) => precache(list.getEntries().map((entry) => entry.name))).observe({
        type: "resource",
        buffered: true,
      });
    })().catch(() => {
      /* sin trabajador la app funciona igual, solo que no sin conexión */
    });
  });
}

export function createInstallEntry(container: HTMLElement, i18n: I18n): void {
  const box = node("div", "install-entry");
  const action = button("");
  action.className = "install";
  const hint = node("p", "install-hint");
  hint.hidden = true;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const touch = window.matchMedia("(pointer: coarse)").matches;
  const standalone = () => window.matchMedia("(display-mode: standalone)").matches;

  const paint = () => {
    action.textContent = `⤓ ${i18n.t("web.install")}`;
    hint.textContent = i18n.t(ios ? "web.install_ios" : "web.install_menu");
    action.hidden = standalone() || (!deferred && !ios && !touch);
    if (action.hidden) hint.hidden = true;
    box.hidden = action.hidden;
  };
  action.addEventListener("click", () => {
    if (deferred) {
      // El aviso solo sirve una vez; si se rechaza, el navegador manda otro.
      void deferred.prompt();
      deferred = null;
      paint();
    } else hint.hidden = !hint.hidden;
  });
  listeners.push(paint);
  i18n.paint(paint);
  box.append(action, hint);
  container.append(box);
}
