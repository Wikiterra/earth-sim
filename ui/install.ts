/**
 * install.ts — la app como aplicación instalable: registra el trabajador de
 * servicio y ofrece «Instalar» donde el navegador lo permite.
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
      active?.postMessage({ precache: [location.origin + location.pathname] });
      // Lo ya pedido y lo que se pida después: el terreno llega más tarde.
      new PerformanceObserver((list) => active?.postMessage({ precache: list.getEntries().map((entry) => entry.name) })).observe({
        type: "resource",
        buffered: true,
      });
    })().catch(() => {
      /* sin trabajador la app funciona igual, solo que no sin conexión */
    });
  });
}

export function createInstallEntry(container: HTMLElement, i18n: I18n): void {
  const action = button("");
  action.className = "install";
  // Safari no avisa: en iPhone y iPad se instala a mano y hay que decir cómo.
  const hint = node("p", "install-hint");
  hint.hidden = true;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const standalone = () => window.matchMedia("(display-mode: standalone)").matches;

  const paint = () => {
    action.textContent = `⤓ ${i18n.t("web.install")}`;
    hint.textContent = i18n.t("web.install_ios");
    action.hidden = standalone() || (!deferred && !ios);
    if (action.hidden) hint.hidden = true;
  };
  action.addEventListener("click", () => {
    if (deferred) void deferred.prompt();
    else hint.hidden = !hint.hidden;
  });
  listeners.push(paint);
  i18n.paint(paint);
  container.append(action, hint);
}
