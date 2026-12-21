/**
 * camera-bar.ts — datos de la cámara en vivo, al estilo de Google Earth: altura,
 * posición, cota del terreno y barra de escala. Sin botones de subir y bajar:
 * en órbita se usa el zoom (+/−, rueda o pellizco) y a pie, la mirada.
 */

import { dms, formatNumber, planeCoords, scaleBar } from "../core/coords";
import { formatDistance, formatKilometers } from "../core/units";
import type { SimState } from "../sim/state";
import { node } from "./dom";
import type { I18n } from "./i18n";
import type { Preferences } from "./preferences";

export interface CameraInfo {
  lat: number;
  lng: number;
  altitude: number;
  surface: number;
  metersPerPixel: number;
  /** A pie, la distancia a la que se mide la escala. */
  at?: number;
}

const SCALE_MAX_PX = 110;
const REFRESH_MS = 150;

export function createCameraBar(
  state: SimState,
  i18n: I18n,
  preferences: Preferences,
  info: () => CameraInfo,
): HTMLElement {
  const box = node("div", "camera-bar");
  const text = node("button", "camera-text");
  text.type = "button";
  text.setAttribute("aria-expanded", "false");
  text.addEventListener("click", () => text.setAttribute("aria-expanded", String(box.classList.toggle("expanded"))));
  const label = node("span", "camera-extra");
  const place = node("span");
  const ground = node("span", "camera-extra");
  text.append(label, place, ground);
  const scale = node("span", "camera-scale");
  const scaleText = node("span");
  const ruler = node("span", "camera-ruler");
  ruler.setAttribute("aria-hidden", "true");
  scale.append(ruler, scaleText);

  box.append(scale, text);

  const length = (meters: number) =>
    meters >= 100_000
      ? formatKilometers(meters / 1000, preferences.units)
      : formatDistance(meters, preferences.units).replace(/[.,]00(?= )/, "");

  let last = "";
  const refresh = () => {
    const c = info();
    const where =
      state.WorldShape === "sphere"
        ? `${dms(c.lat, "N", "S")} ${dms(c.lng, i18n.t("web.east"), i18n.t("web.west"))}`
        : (() => {
            const p = planeCoords(state.WorldShape, c.lat, c.lng);
            return `x ${formatNumber(p.x)} km · z ${formatNumber(p.z)} km`;
          })();
    const bar = scaleBar(c.metersPerPixel, SCALE_MAX_PX);
    // En órbita la altura es la equivalente a lo que se ve, no la de una cámara real.
    const from = state.WalkMode
      ? `${i18n.t("web.camera")}: ${length(c.altitude)}, `
      : `${i18n.t("web.camera_view")} ≈ ${length(c.altitude)}, `;
    const line = `${from}${where}, ${length(c.surface)}`;
    const next = `${line}|${bar.px.toFixed(0)}|${bar.meters}|${state.WalkMode}`;
    if (next === last) return;
    last = next;
    label.textContent = from;
    place.textContent = where;
    ground.textContent = `, ${length(c.surface)}`;
    text.title = i18n.t("web.camera_tip");
    scaleText.textContent = length(bar.meters);
    scale.setAttribute("aria-label", `${i18n.t("web.scale")} ${length(bar.meters)}`);
    ruler.style.width = `${bar.px.toFixed(0)}px`;
    // A pie la escala depende de la distancia: es la del horizonte.
    scale.title = c.at ? i18n.t("web.scale_at").replace("%s", length(c.at)) : "";
  };
  window.setInterval(refresh, REFRESH_MS);
  return box;
}
