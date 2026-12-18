/**
 * joystick.ts — palanca táctil para andar en el modo Explorar.
 */

import type { SimState } from "../sim/state";
import type { I18n } from "./i18n";

/** De un desplazamiento en píxeles a (adelante, lateral), con módulo 1 como máximo. */
export function joystickVector(dx: number, dy: number, radius: number): { forward: number; strafe: number } {
  const scaleName = 1 / Math.max(Math.hypot(dx, dy), radius);
  // En pantalla la y crece hacia abajo: empujar hacia arriba es avanzar.
  return { forward: 0 - dy * scaleName, strafe: dx * scaleName };
}

export function createJoystick(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  push: (forward: number, strafe: number) => void,
): void {
  const base = document.createElement("div");
  base.className = "joystick";
  base.setAttribute("role", "application");
  i18n.paint(() => base.setAttribute("aria-label", i18n.t("web.stick")));
  const knob = document.createElement("span");
  base.append(knob);
  root.append(base);

  let pointer: number | null = null;
  const release = () => {
    pointer = null;
    knob.style.transform = "";
    push(0, 0);
  };
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== pointer) return;
    const box = base.getBoundingClientRect();
    const radius = box.width / 2;
    const v = joystickVector(ev.clientX - box.left - radius, ev.clientY - box.top - radius, radius);
    knob.style.transform = `translate(${v.strafe * radius * 0.6}px, ${-v.forward * radius * 0.6}px)`;
    push(v.forward, v.strafe);
  };
  base.addEventListener("pointerdown", (ev) => {
    pointer = ev.pointerId;
    base.setPointerCapture(ev.pointerId);
    move(ev);
  });
  base.addEventListener("pointermove", move);
  base.addEventListener("pointerup", release);
  base.addEventListener("pointercancel", release);

  const paint = () => {
    base.classList.toggle("is-active", state.WalkMode);
    // Al salir del paseo con el dedo puesto, que no siga andando al volver.
    if (!state.WalkMode && pointer !== null) release();
  };
  state.on(paint);
  paint();
}
