/**
 * joystick.ts — palancas táctiles del modo Explorar: la izquierda mueve al
 * héroe (relativo a la cámara) y la derecha gira la cámara (360° y cabeceo).
 * Solo se ven con el dedo (pointer: coarse) mientras se explora.
 */

import type { SimState } from "../sim/state";
import type { I18n } from "./i18n";

/** De un desplazamiento en píxeles a (adelante, lateral), con módulo 1 como máximo. */
export function joystickVector(dx: number, dy: number, radius: number): { forward: number; strafe: number } {
  const scaleName = 1 / Math.max(Math.hypot(dx, dy), radius);
  // En pantalla la y crece hacia abajo: empujar hacia arriba es avanzar.
  return { forward: 0 - dy * scaleName, strafe: dx * scaleName };
}

function stick(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  className: string,
  labelKey: string,
  push: (x: number, y: number) => void,
): void {
  const base = document.createElement("div");
  base.className = `joystick ${className}`;
  base.setAttribute("role", "application");
  i18n.paint(() => base.setAttribute("aria-label", i18n.t(labelKey)));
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
  base.addEventListener("lostpointercapture", release);

  const paint = () => {
    base.classList.toggle("is-active", state.WalkMode);
    // Al salir del paseo con el dedo puesto, que no siga andando al volver.
    if (!state.WalkMode && pointer !== null) release();
  };
  state.on(paint);
  paint();
}

/** Palanca izquierda: avanzar/retroceder y lateral, de −1 a 1. */
export function createJoystick(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  push: (forward: number, strafe: number) => void,
): void {
  stick(root, state, i18n, "move-stick", "web.stick", (forward, strafe) => push(forward, strafe));
}

/** Palanca derecha: giro de cámara; x a la derecha, y hacia arriba, de −1 a 1. */
export function createLookJoystick(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  look: (x: number, y: number) => void,
): void {
  // El gesto da (adelante, lateral): para la cámara, lateral = x (derecha) y adelante = y (arriba).
  stick(root, state, i18n, "look-stick", "web.stick_look", (forward, strafe) => look(strafe, forward));
}
