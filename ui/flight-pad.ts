/**
 * flight-pad.ts — el turbo del héroe. Ya no hay botón de volar ni de subir y
 * bajar: el vuelo es automático (en el suelo se anda; al despegar, vuelo libre
 * en 3D) y la altitud la da el cabeceo al avanzar. Con teclado, el botón dice
 * su tecla y se enciende al pulsarla; con el dedo, es un interruptor grande
 * que se deja puesto: con turbo, empujar la palanca hacia delante despega.
 */

import type { SimState } from "../sim/state";
import { button, node } from "./dom";
import type { I18n } from "./i18n";
import { icon } from "./icons";

export interface FlightKeys {
  press(code: string, down: boolean): void;
  onKeys(listener: (keys: ReadonlySet<string>) => void): void;
}

export function createFlightPad(root: HTMLElement, state: SimState, i18n: I18n, keys: FlightKeys): void {
  const box = node("div", "flight-pad");
  const b = button();
  b.className = "flight-turbo";
  b.innerHTML = `${icon("turbo")}<span class="txt"></span><kbd>⇧</kbd>`;
  const text = b.querySelector(".txt")!;
  i18n.paint(() => {
    text.textContent = i18n.t("web.turbo");
    b.title = `${i18n.t("web.turbo")} (⇧)`;
    b.setAttribute("aria-label", i18n.t("web.turbo"));
  });
  // El turbo se deja puesto: con un dedo no se puede mantener y mover la palanca a la vez.
  let on = false;
  b.addEventListener("click", () => keys.press("ShiftLeft", (on = !on)));
  box.append(b);
  root.append(box);

  keys.onKeys((pressed) => {
    b.setAttribute("aria-pressed", String(pressed.has("ShiftLeft") || pressed.has("ShiftRight")));
  });
  const refresh = () => {
    box.hidden = !state.WalkMode;
    box.classList.toggle("eyes", state.HorizonMode);
  };
  state.on(refresh);
  refresh();
}
