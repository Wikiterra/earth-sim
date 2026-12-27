/**
 * horizon-panel.ts — «Info del horizonte».
 *
 * Visible en escritorio durante Explorar y, en cualquier tamaño, en la vista
 * periscópica (sus ojos, prismáticos, telescopio); en móvil, en tercera persona,
 * vive en el menú. Muestra por defecto las
 * alturas (ojo/cámara y héroe), la distancia al horizonte óptico —el geométrico
 * recortado por la visibilidad del medio—, el borde del mundo y la caída en
 * disco/rectángulo, la línea de visión y el blanco que mide el láser. Las
 * fórmulas y la refracción van plegadas en «Ajustes y fórmulas». Ya no hay
 * objetivos prefijados, ni aumento, ni botón de mirar al horizonte: el aumento
 * se controla con la rueda o los botones de zoom y la mirada con la cámara.
 */

import { FOCAL_MAX_MM, FOCAL_MIN_MM, opticalHorizon, REFRACTIONS, targetData, visibilityAt } from "../core/horizon-view";
import { airAt, refractionAt } from "../core/atmosphere";
import { shapeView } from "../core/shape-horizon";
import { formatDistance, formatHeight } from "../core/units";
import type { AimInfo } from "../core/aim";
import type { SimState } from "../sim/state";
import { node } from "./dom";
import { fenced, frac, math, row, sqrt, sup, words, type Term } from "./mathml";
import type { Preferences } from "./preferences";
import type { I18n } from "./i18n";

const SOURCE_URL = "https://walter.bislins.ch/bloge/index.asp?page=Advanced+Earth+Curvature+Calculator";
/** Un móvil apaisado también es ancho: hace falta alto. La misma consulta va en `horizon.css`. */
const DESKTOP = "(min-width: 901px) and (min-height: 501px)";

const degreesText = (rad: number) => `${((rad * 180) / Math.PI).toFixed(3)}°`;

export interface HorizonPanel {
  /** Blanco medido por el láser (null si está apagado). */
  setAim(info: AimInfo | null): void;
}

export function createHorizonPanel(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  preferences: Preferences,
): HorizonPanel {
  const height = (m: number) => formatHeight(m, preferences.units);
  const span = (m: number) => formatDistance(m, preferences.units);
  const t = (key: string) => i18n.t(`web.${key}`);
  const desktop = window.matchMedia(DESKTOP);

  const panel = node("section", "horizon-panel");
  panel.hidden = true;
  i18n.paint(() => panel.setAttribute("aria-label", t("hz_info")));

  const head = node("button", "hz-head");
  head.type = "button";
  const headText = node("span", "txt");
  head.append(headText);
  i18n.paint(() => {
    headText.textContent = t("hz_info");
    head.setAttribute("aria-label", t("hz_info"));
  });
  const body = node("div", "hz-body");
  const fold = (folded: boolean) => {
    body.hidden = folded;
    head.setAttribute("aria-expanded", String(!folded));
  };
  fold(!desktop.matches);
  head.addEventListener("click", () => fold(!body.hidden));

  // --- datos visibles por defecto ---
  const table = node("dl", "hz-data");
  body.append(table);

  // --- zoom de la vista periscópica, en milímetros (escala logarítmica) ---
  const zoomRow = node("label", "hz-zoom");
  const zoom = node("input");
  zoom.type = "range";
  zoom.min = String(Math.log(FOCAL_MIN_MM));
  zoom.max = String(Math.log(FOCAL_MAX_MM));
  zoom.step = "0.01";
  const zoomText = node("output");
  i18n.paint(() => zoom.setAttribute("aria-label", t("hz_zoom")));
  zoom.addEventListener("input", () => {
    state.FocalMm = Math.round(Math.exp(Number(zoom.value)));
    state.update();
  });
  zoomRow.append(zoom, zoomText);

  // --- ajustes y fórmulas, plegados ---
  const details = node("details", "hz-details");
  const summary = node("summary");
  i18n.paint(() => (summary.textContent = t("hz_details")));
  details.append(summary);

  const refractionRow = node("label", "param-row");
  const refractionLabel = node("span");
  i18n.paint(() => (refractionLabel.textContent = t("hz_refraction")));
  const refraction = node("select");
  for (const value of REFRACTIONS) {
    const option = node("option");
    option.value = value;
    i18n.paint(() => {
      option.textContent = value === "pt" ? t("hz_refr_pt") : value === "0" ? t("hz_refr_off") : value === "0.5" ? t("hz_refr_cold") : value === "-0.2" ? t("hz_refr_hot") : `k = ${value}`;
    });
    refraction.append(option);
  }
  refraction.addEventListener("change", () => {
    state.Refraction = refraction.value;
    state.update();
  });
  refractionRow.append(refractionLabel, refraction);
  details.append(refractionRow);

  const flatNote = node("p", "hz-flat");
  i18n.paint(() => (flatNote.textContent = t("horizon_flat_note")));
  details.append(flatNote);

  // Aire estándar a la altura del ojo: presión y temperatura con las que se calcula la refracción.
  const airNote = node("p", "hz-air");

  const list = node("ul", "hz-formulas");
  const credit = node("p", "hz-credit");
  const link = node("a");
  link.href = SOURCE_URL;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "Walter Bislin";
  const creditText = node("span");
  i18n.paint(() => (creditText.textContent = t("hz_credit")));
  credit.append(creditText, " ", link);
  details.append(list, airNote, credit);
  body.append(details);

  // El zoom queda fuera de lo que se pliega: siempre a mano.
  panel.append(head, zoomRow, body);
  root.append(panel);

  let aim: AimInfo | null = null;
  const flat = () => state.WorldShape !== "sphere";
  const currentView = () =>
    shapeView(
      { shape: state.WorldShape, lat: state.ObserverLat, lng: state.ObserverLong, heading: state.WalkHeading },
      state.WalkAltitude,
      refractionAt(state.Refraction, state.WalkAltitude, state.Pressure, state.Temperature),
    );

  const paint = () => {
    // En escritorio y dentro del menú del móvil, también en tercera persona; en tableta, solo en la vista periscópica.
    const show = state.WalkMode && (state.HorizonMode || desktop.matches || panel.closest(".compact-menu") !== null);
    panel.hidden = !show;
    if (!show) return;
    zoomRow.hidden = !state.HorizonMode;
    zoom.value = String(Math.log(state.FocalMm));
    zoomText.textContent = `${Math.round(state.FocalMm)} mm`;
    const v = currentView();
    const optical = opticalHorizon(v, visibilityAt(state.Visibility, state.WalkAltitude));
    const isFlat = flat();
    refractionRow.hidden = isFlat;
    flatNote.hidden = !isFlat;
    refraction.value = state.Refraction;
    const air = airAt(state.WalkAltitude, state.Pressure, state.Temperature);
    airNote.textContent = t("hz_air")
      .replace("%s", height(state.WalkAltitude))
      .replace("%s", `${air.pressureMbar.toFixed(1)} hPa`)
      .replace("%s", `${air.temperatureK.toFixed(1)} K`);

    const rows: Array<[string, string]> = [];
    rows.push([t("hz_horizon_dist"), span(optical.distance)]);
    rows.push([t("hz_visibility"), span(optical.visibility)]);
    if (isFlat) {
      rows.push([t("hz_edge"), span(v.distance)]);
      rows.push([t("hz_dip"), degreesText(v.refractedDip)]);
    }
    rows.push([t("hz_sight"), span(v.sightDrop)]);

    // Blanco del láser: distancia y altura sobre su suelo, y parte oculta si es un objeto.
    if (aim && aim.kind !== "sky") {
      const label = (
        t("aim_ground").replace("%s", "")
      )
        .replace(/[·\-–—]\s*$/, "")
        .trim();
      rows.push([t("hz_laser_target"), label]);
      rows.push([t("hz_laser_dist"), span(aim.distance)]);
      rows.push([t("hz_laser_height"), height(aim.height)]);
      if (aim.height > 0.25) {
        const o = targetData(Math.max(aim.distance, 1), aim.height, v);
        rows.push([t("hz_hidden"), height(o.objHidden)]);
      }
    } else {
      rows.push([t("hz_laser_target"), aim ? t("aim_sky") : "—"]);
    }

    table.replaceChildren(
      ...rows.flatMap(([label, value]) => {
        const dt = node("dt");
        dt.textContent = label;
        const dd = node("dd");
        dd.textContent = value;
        return [dt, dd];
      }),
    );

    // Fórmulas (plegadas): las de siempre más el horizonte óptico.
    const k = v.k.toFixed(3);
    const Rr = "R′";
    const cos = (...of: Term[]) => row("cos", fenced(...of));
    const alpha = [t("hz_dip"), math("α", "=", "arctan", frac("h", "D"))] as [string, MathMLElement];
    const edge: Array<[string, MathMLElement]> =
      state.WorldShape === "disc"
        ? [[t("hz_edge"), math("D", "=", "r", "·", "cos", "A", "+", sqrt(sup("R", "2"), "−", sup("r", "2"), sup("sin", "2"), "A"))]]
        : [[t("hz_edge"), math("D", "=", "min", fenced(frac(row("X", "−", "x"), row("sin", "A")), words(", "), frac(row("Z", "−", "z"), row("cos", "A"))))]];
    const after = [t("hz_horizon_dist"), math("s", "ópt", "=", "min", "(", "s", ",", "V", ")", "=", words(span(optical.distance)))] as [string, MathMLElement];
    const globe: Array<[string, MathMLElement]> = [
      ["", math("k", "=", "503", "·", frac("P", sup("T", "2")), "·", fenced("0.0343", "+", frac("dT", "dh")), "=", k)],
      ["", math(Rr, "=", frac("R", row("1", "−", "k")), "=", words(span(v.radius)))],
      [t("hz_dip"), math("α", "=", "arccos", frac(Rr, row(Rr, "+", "h")), "=", words(degreesText(v.refractedDip)))],
      [t("hz_horizon_dist"), math("s", "=", Rr, "·", "α", "=", words(span(v.distance)))],
      [t("hz_drop"), math(Rr, "·", fenced("1", "−", cos(frac("d", Rr))))],
      ["", math("β", "=", frac("d", Rr), "−", "α")],
    ];
    const formulas = isFlat ? [...edge, alpha, after] : [...globe, after];
    list.replaceChildren(
      ...formulas.map(([label, formula]) => {
        const li = node("li");
        if (label) li.append(label);
        li.append(formula);
        return li;
      }),
    );
  };

  state.on(paint);
  i18n.paint(paint);
  desktop.addEventListener("change", paint);

  return {
    setAim(info) {
      aim = info;
      paint();
    },
  };
}
