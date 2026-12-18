/**
 * altitude.ts — barra vertical de altura para Explorar (port de
 * `earth-sim-godot/ui/altitude_slider.gd`).
 *
 * Existe porque el vuelo libre solo tenía teclas (E/Q): en tableta o móvil no
 * había forma de subir o bajar. Arriba sube, abajo baja al suelo, de 0 a 12 km
 * con escala logarítmica (`core/walker.ts`). Va aparte del paseo y del zoom
 * para no robar gestos que ya funcionan.
 */

import { altitudeFromFraction, fractionFromAltitude, MAX_ALTITUDE_M, MIN_ALTITUDE_M } from "../core/walker";
import { M_PER_FOOT, formatHeight, type UnitSystem } from "../core/units";
import type { SimState } from "../sim/state";
import { node } from "./dom";
import type { Preferences } from "./preferences";
import type { I18n } from "./i18n";

const TRACK = 6;

/** Alturas rotuladas junto a la barra, en metros. */
const ALTITUDE_MARKS: Record<UnitSystem, ReadonlyArray<readonly [number, string]>> = {
  metric: [
    [0, "0"],
    [10, "10 m"],
    [100, "100 m"],
    [1000, "1 km"],
    [12_000, "12 km"],
  ],
  imperial: [
    [0, "0"],
    [30 * M_PER_FOOT, "30 ft"],
    [300 * M_PER_FOOT, "300 ft"],
    [3000 * M_PER_FOOT, "3k ft"],
    [12_000, "39k ft"],
  ],
};

export function createAltitudeBar(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  preferences: Preferences,
): { refresh(): void } {
  const box = document.createElement("div");
  box.className = "altitude";
  box.hidden = true;
  box.setAttribute("role", "group");
  i18n.paint(() => box.setAttribute("aria-label", i18n.t("web.altitude")));

  const value = document.createElement("output");
  value.className = "altitude-value";
  const track = document.createElement("div");
  track.className = "altitude-track";
  track.tabIndex = 0;
  track.setAttribute("role", "slider");
  i18n.paint(() => {
    track.setAttribute("aria-label", i18n.t("web.altitude"));
    track.title = i18n.t("web.altitude");
  });
  track.setAttribute("aria-valuemin", String(MIN_ALTITUDE_M));
  track.setAttribute("aria-valuemax", String(MAX_ALTITUDE_M));
  const knob = document.createElement("span");
  knob.className = "altitude-knob";
  const scaleName = node("div", "altitude-scale");
  scaleName.setAttribute("aria-hidden", "true");
  track.append(scaleName, knob);
  box.append(value, track);
  /** Posición vertical en la pista de una altura. */
  const up = (meters: number) => {
    const below = 1 - fractionFromAltitude(meters);
    return `calc(${TRACK}px + ${below.toFixed(4)} * (100% - ${2 * TRACK}px))`;
  };
  root.append(box);

  const setFromY = (clientY: number) => {
    const r = track.getBoundingClientRect();
    const t = 1 - Math.min(Math.max((clientY - r.top - TRACK) / Math.max(r.height - 2 * TRACK, 1), 0), 1);
    state.WalkAltitude = altitudeFromFraction(t);
    state.update();
  };

  let dragging = false;
  track.addEventListener("pointerdown", (ev) => {
    dragging = true;
    track.setPointerCapture(ev.pointerId);
    setFromY(ev.clientY);
    ev.preventDefault();
  });
  track.addEventListener("pointermove", (ev) => {
    if (dragging) setFromY(ev.clientY);
  });
  const release = (ev: PointerEvent) => {
    dragging = false;
    if (track.hasPointerCapture(ev.pointerId)) track.releasePointerCapture(ev.pointerId);
  };
  track.addEventListener("pointerup", release);
  track.addEventListener("pointercancel", release);
  track.addEventListener("keydown", (ev) => {
    if (ev.code === "ArrowUp" || ev.code === "ArrowDown" || ev.code === "PageUp" || ev.code === "PageDown") {
      ev.preventDefault();
      // Los pasos son de la barra, no en metros: finos abajo y largos arriba.
      const step = ev.code === "PageUp" || ev.code === "PageDown" ? 0.1 : 0.01;
      const sign = ev.code === "ArrowUp" || ev.code === "PageUp" ? 1 : -1;
      state.WalkAltitude = altitudeFromFraction(fractionFromAltitude(state.WalkAltitude) + sign * step);
      state.update();
    }
  });

  const refresh = () => {
    box.hidden = !state.WalkMode;
    if (!state.WalkMode) return;
    const text = formatHeight(state.WalkAltitude, preferences.units);
    value.textContent = text;
    knob.style.top = up(state.WalkAltitude);
    track.setAttribute("aria-valuenow", String(Math.round(state.WalkAltitude)));
    track.setAttribute("aria-valuetext", text);
    if (scaleName.dataset.system !== preferences.units) {
      scaleName.dataset.system = preferences.units;
      scaleName.replaceChildren(
        ...ALTITUDE_MARKS[preferences.units].map(([meters, label]) => {
          const brand = node("span");
          brand.textContent = label;
          brand.style.top = up(meters);
          return brand;
        }),
      );
    }
  };
  state.on(refresh);
  i18n.paint(refresh);
  refresh();
  return { refresh };
}
