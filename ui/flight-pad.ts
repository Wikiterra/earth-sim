/**
 * flight-pad.ts — mandos de vuelo: volar, subir, bajar y turbo. Con teclado son
 * a la vez el indicador (cada botón dice su tecla y se enciende al pulsarla);
 * con el dedo, botones grandes.
 */

import type { SimState } from "../sim/state";
import { button, node } from "./dom";
import type { I18n } from "./i18n";
import { icon } from "./icons";

export interface FlightKeys {
  press(code: string, down: boolean): void;
  onKeys(listener: (keys: ReadonlySet<string>) => void): void;
}

const CONTROLS = [
  { name: "fly", code: "KeyF", key: "F", also: [] },
  { name: "ascend", code: "Space", key: "␣", also: ["KeyE", "PageUp"] },
  { name: "descend", code: "KeyC", key: "C", also: ["KeyQ", "PageDown"] },
  { name: "turbo", code: "ShiftLeft", key: "⇧", also: ["ShiftRight"] },
] as const;

export function createFlightPad(root: HTMLElement, state: SimState, i18n: I18n, keys: FlightKeys): void {
  const box = node("div", "flight-pad");
  const buttons = CONTROLS.map(({ name, code, key }) => {
    const b = button();
    b.className = `flight-${name}`;
    b.innerHTML = `${icon(name)}<span class="txt"></span><kbd>${key}</kbd>`;
    const text = b.querySelector(".txt")!;
    i18n.paint(() => {
      text.textContent = i18n.t(`web.${name}`);
      b.title = `${i18n.t(`web.${name}`)} (${key})`;
    });
    if (name === "turbo") {
      // El turbo se deja puesto: con un dedo no se puede mantener y volar a la vez.
      let on = false;
      b.addEventListener("click", () => keys.press(code, (on = !on)));
    } else {
      const set = (down: boolean) => () => keys.press(code, down);
      b.addEventListener("pointerdown", (ev) => {
        b.setPointerCapture(ev.pointerId);
        keys.press(code, true);
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) b.addEventListener(type, set(false));
      // Mantener el dedo no debe abrir el menú del navegador.
      b.addEventListener("contextmenu", (ev) => ev.preventDefault());
    }
    box.append(b);
    return b;
  });
  root.append(box);

  keys.onKeys((pressed) => {
    CONTROLS.forEach(({ code, also }, i) => {
      buttons[i]!.setAttribute("aria-pressed", String([code, ...also].some((k) => pressed.has(k))));
    });
  });
  const refresh = () => {
    box.hidden = !state.WalkMode;
    box.classList.toggle("eyes", state.HorizonMode);
  };
  state.on(refresh);
  refresh();
}
