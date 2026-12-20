/**
 * flight-pad.ts — con el dedo, dos botones como en una consola portátil: A salta
 * y, en el aire, despega (mantenido, turbo); B es el láser. Con teclado no hay
 * botones en pantalla.
 */

import type { SimState } from "../sim/state";
import { button, node } from "./dom";
import type { I18n } from "./i18n";

export interface PadActions {
  press(code: string, down: boolean): void;
  triggerAction(): void;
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
  const b = pad("b", "laser");
  const a = pad("a", "jump");
  b.addEventListener("pointerdown", () => actions.toggleLaser());
  a.addEventListener("pointerdown", (ev) => {
    a.setPointerCapture(ev.pointerId);
    if (state.HeroPhase === "fly") actions.press("ShiftLeft", true);
    else actions.triggerAction();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    a.addEventListener(type, () => actions.press("ShiftLeft", false));
  }
  root.append(box);

  const refresh = () => {
    box.hidden = !state.WalkMode;
    b.setAttribute("aria-pressed", String(actions.powers.laser));
  };
  state.on(refresh);
  refresh();
}
