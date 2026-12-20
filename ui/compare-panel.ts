/** compare-panel.ts — globo y disco lado a lado, con un corte esquemático de cada uno. */

import { compare, type Side } from "../core/compare";
import { refractionAt } from "../core/atmosphere";
import { formatDistance, formatHeight } from "../core/units";
import type { SimState } from "../sim/state";
import { node, panelHeader } from "./dom";
import type { I18n } from "./i18n";
import { createSheet, type Leaf } from "./panels";
import type { Preferences } from "./preferences";

const rad = Math.PI / 180;

/** Corte de lado, sin escala: ojo a la izquierda, objetivo a la derecha y la dirección del Sol. */
function drawing(flat: boolean, hiddenPart: number, sunElevation: number): string {
  const ground = flat ? "M0 96 H300" : "M0 112 Q150 66 300 112";
  const base = flat ? 96 : 104;
  const top = base - 56;
  const cut = base - 56 * hiddenPart;
  // El Sol sale del observador con su altura verdadera sobre el horizonte.
  const sx = 40 + 46 * Math.cos(sunElevation * rad);
  const sy = 84 - 46 * Math.sin(sunElevation * rad);
  return `<svg viewBox="0 0 300 130" role="img" class="compare-drawing">
<path d="${ground}" class="ground"/>
<line x1="40" y1="${flat ? 96 : 100}" x2="40" y2="84" class="eye"/><circle cx="40" cy="84" r="4" class="eye-dot"/>
<line x1="256" y1="${base}" x2="256" y2="${top}" class="target"/>
${hiddenPart > 0 ? `<line x1="256" y1="${base}" x2="256" y2="${cut}" class="hidden-part"/>` : ""}
<line x1="40" y1="84" x2="256" y2="${flat ? base : cut}" class="sight"/>
<line x1="40" y1="84" x2="${sx}" y2="${sy}" class="sunray"/><circle cx="${sx}" cy="${sy}" r="6" class="sun"/>
</svg>`;
}

export function createComparePanel(root: HTMLElement, state: SimState, i18n: I18n, preferences: Preferences): Leaf {
  const t = (key: string) => i18n.t(`web.${key}`);
  const panel = node("section", "compare-panel");
  const sheet = createSheet(panel, () => paint());
  const { head } = panelHeader(i18n, "compare_title", () => sheet.close());
  const intro = node("p", "compare-note");
  const sides = node("div", "compare-sides");
  panel.append(head, intro, sides);
  root.append(panel);

  let last = "";
  const paint = () => {
    if (!sheet.isOpen()) return;
    const eye = Math.max(state.WalkAltitude, 1.7);
    const sun = state.derived.SunAnglesGlobe as { azimuth: number; elevation: number };
    const size = state.Target2Height;
    const result = compare({
      lat: state.ObserverLat,
      lng: state.ObserverLong,
      heading: state.WalkHeading,
      eyeHeight: eye,
      k: refractionAt(state.Refraction, state.WalkAltitude, state.Pressure, state.Temperature),
      distance: state.Target2Distance,
      size,
      sun,
      celest: state.derived.SunCelestLatLong as { lat: number; lng: number },
      rotation: state.derived.EarthRotAngle as number,
      domeSize: state.DomeSize,
      domeHeight: state.DomeHeight,
    });
    const units = preferences.units;
    const note = t("compare_note")
      .replace("%s", formatHeight(eye, units))
      .replace("%s", formatHeight(size, units))
      .replace("%s", formatDistance(state.Target2Distance, units));
    const card = (title: string, side: Side, flat: boolean) => {
      const rows = [
        [t("compare_horizon"), formatDistance(side.horizon, units)],
        [t("hz_hidden"), formatHeight(side.hidden, units)],
        [t("compare_sun"), `${side.sun.azimuth.toFixed(0)}° az · ${side.sun.elevation.toFixed(0)}° alt`],
      ];
      return `<article><h3>${title}</h3>${drawing(flat, size > 0 ? side.hidden / size : 0, side.sun.elevation)}
<dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl></article>`;
    };
    const html = card(t("compare_globe"), result.globe, false) + card(t("compare_disc"), result.disc, true);
    // Solo se repinta si algo cambió: con el tiempo en marcha llega cada fotograma.
    const next = `${note}${html}`;
    if (next === last) return;
    last = next;
    intro.textContent = note;
    sides.innerHTML = html;
  };
  state.on(paint);
  i18n.paint(paint);
  return sheet;
}
