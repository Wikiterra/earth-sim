/**
 * flight-pad.ts — turbo y acción de salto/vuelo. Ya no hay botón de volar ni de
 * subir y bajar: en el suelo Espacio salta y, ya en el aire, despega y vuela;
 * el turbo (Mayús) multiplica la velocidad y, avanzando con él, también
 * despega. En escritorio se enseñan como atajos (icono + tecla); en móvil son
 * botones de solo icono.
 */

import type { SimState } from "../sim/state";
import { button, node } from "./dom";
import type { I18n } from "./i18n";
import { icon } from "./icons";

export interface FlightKeys {
  press(code: string, down: boolean): void;
  onKeys(listener: (keys: ReadonlySet<string>) => void): void;
}

export function createFlightPad(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  keys: FlightKeys,
  onAction: () => void,
): void {
  const box = node("div", "flight-pad");

  // Turbo: interruptor (con el dedo no se puede mantener mientras se mueve la palanca).
  const turbo = button();
  turbo.className = "flight-turbo";
  turbo.innerHTML = `${icon("turbo")}<kbd></kbd>`;
  const turboKey = turbo.querySelector("kbd")!;
  let on = false;
  turbo.addEventListener("click", () => keys.press("ShiftLeft", (on = !on)));
  box.append(turbo);

  // Acción: saltar en el suelo; en el aire (o saltando), despegar y volar.
  const action = button();
  action.className = "flight-action";
  action.innerHTML = `${icon("jump")}<kbd></kbd>`;
  const actionKey = action.querySelector("kbd")!;
  action.addEventListener("click", () => onAction());
  box.append(action);
  root.append(box);

  keys.onKeys((pressed) => {
    turbo.setAttribute("aria-pressed", String(pressed.has("ShiftLeft") || pressed.has("ShiftRight")));
  });

  const paintAction = () => {
    const key = state.HeroPhase === "walk" ? "web.jump" : "web.fly_action";
    action.title = `${i18n.t(key)} (${i18n.t("web.key_jump")})`;
    action.setAttribute("aria-label", i18n.t(key));
  };

  i18n.paint(() => {
    turbo.title = `${i18n.t("web.turbo")} (${i18n.t("web.key_turbo")})`;
    turbo.setAttribute("aria-label", i18n.t("web.turbo"));
    turboKey.textContent = i18n.t("web.key_turbo");
    actionKey.textContent = i18n.t("web.key_jump");
    paintAction();
  });

  const refresh = () => {
    box.hidden = !state.WalkMode;
    box.classList.toggle("eyes", state.HorizonMode);
    action.dataset.phase = state.HeroPhase;
    action.setAttribute("aria-pressed", String(state.HeroPhase === "fly"));
    paintAction();
  };
  state.on(refresh);
  refresh();
}
