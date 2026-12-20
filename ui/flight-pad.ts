/**
 * flight-pad.ts — con el dedo, dos botones como en una consola portátil: A es
 * el láser y B, mantenido, el turbo. Se salta y despega con dos toques en la
 * palanca. Con teclado no hay botones en pantalla.
 */

import type { SimState } from "../sim/state";
import { button, node } from "./dom";
import type { I18n } from "./i18n";

export interface PadActions {
  press(code: string, down: boolean): void;
  toggleLaser(): void;
  readonly powers: { laser: boolean };
}

export function createFlightPad(root: HTMLElement, state: SimState, i18n: I18n, actions: PadActions): void {
  const box = node("div", "flight-pad");
  const pad = (name: "a" | "b", label: string) => {
    const b = button(name.toUpperCase());
    b.className = `pad-${name}`;
    i18n.paint(() => b.setAttribute("aria-label", i18n.t(`web.${label}`)));
    b.addEventListener("contextmenu", (ev) => ev.preventDefault());
    box.append(b);
    return b;
  };
  const b = pad("b", "turbo");
  const a = pad("a", "laser");
  a.addEventListener("pointerdown", () => actions.toggleLaser());
  b.addEventListener("pointerdown", (ev) => {
    b.setPointerCapture(ev.pointerId);
    actions.press("ShiftLeft", true);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    b.addEventListener(type, () => actions.press("ShiftLeft", false));
  }
  root.append(box);

  const refresh = () => {
    box.hidden = !state.WalkMode;
    a.setAttribute("aria-pressed", String(actions.powers.laser));
  };
  state.on(refresh);
  refresh();
}
