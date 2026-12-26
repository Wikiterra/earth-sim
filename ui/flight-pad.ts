/**
 * flight-pad.ts — con el dedo, tres botones en Explorar: saltar (y, otra vez en
 * el aire, despegar), turbo y láser. Turbo y láser se encienden y se apagan con
 * un toque, para que el pulgar quede libre y pueda mirar. Con teclado no hay
 * botones en pantalla.
 */

import type { SimState } from "../sim/state";
import { button, node } from "./dom";
import type { I18n } from "./i18n";
import { icon } from "./icons";

const TURBO_KEY = "ShiftLeft";

export interface PadActions {
  press(code: string, down: boolean): void;
  /** Avisa de las teclas pulsadas: el turbo también se apaga solo al perder el foco. */
  onKeys(listener: (keys: ReadonlySet<string>) => void): void;
  triggerAction(): void;
  toggleLaser(): void;
  readonly powers: { laser: boolean };
}

export function createFlightPad(root: HTMLElement, state: SimState, i18n: I18n, actions: PadActions): void {
  const box = node("div", "flight-pad");
  const pad = (name: "laser" | "turbo" | "jump", act: () => void) => {
    const b = button("");
    b.className = `pad-${name}`;
    b.innerHTML = icon(name);
    i18n.paint(() => b.setAttribute("aria-label", i18n.t(`web.${name}`)));
    b.addEventListener("contextmenu", (ev) => ev.preventDefault());
    b.addEventListener("pointerdown", act);
    // Con teclado o lector de pantalla llega un clic sin puntero.
    b.addEventListener("click", (ev) => {
      if (ev.detail === 0) act();
    });
    box.append(b);
    return b;
  };
  let turboOn = false;
  const laser = pad("laser", () => actions.toggleLaser());
  const turbo = pad("turbo", () => actions.press(TURBO_KEY, !turboOn));
  pad("jump", () => actions.triggerAction());
  root.append(box);

  actions.onKeys((keys) => {
    turboOn = keys.has(TURBO_KEY);
    turbo.setAttribute("aria-pressed", String(turboOn));
  });
  const refresh = () => {
    box.hidden = !state.WalkMode;
    laser.setAttribute("aria-pressed", String(actions.powers.laser));
    if (!state.WalkMode && turboOn) actions.press(TURBO_KEY, false);
  };
  turbo.setAttribute("aria-pressed", "false");
  state.on(refresh);
  refresh();
}
