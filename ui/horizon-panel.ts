/**
 * horizon-panel.ts — controles y datos del modo Horizonte.
 *
 * El panel empieza plegado para no tapar la escena; dentro, el telescopio, la
 * refracción y los objetivos, y en otro nivel los datos y las fórmulas.
 */

import {
  refractionCoefficient,
  targetData,
  frameTarget,
  FOCAL_MAX_MM,
  FOCAL_MIN_MM,
  REFRACTIONS,
} from "../core/horizon-view";
import { shapeView } from "../core/shape-horizon";
import { heightField, distanceField, formatHeight, formatDistance, formatTemperature } from "../core/units";
import type { SimState } from "../sim/state";
import { TARGET_AZIMUTH } from "../world/landscape";
import { node } from "./dom";
import { frac, math, row, sqrt, sup, words, type Term } from "./mathml";
import type { Preferences } from "./preferences";
import type { I18n } from "./i18n";

const TARGETS = [
  { distance: "TargetDistance", high: "TargetHeight" },
  { distance: "Target2Distance", high: "Target2Height" },
] as const;

const SOURCE_URL = "https://walter.bislins.ch/bloge/index.asp?page=Advanced+Earth+Curvature+Calculator";

const degreesText = (rad: number) => `${((rad * 180) / Math.PI).toFixed(3)}°`;

export function createHorizonPanel(
  root: HTMLElement,
  state: SimState,
  i18n: I18n,
  preferences: Preferences,
): void {
  const height = (m: number) => formatHeight(m, preferences.units);
  const span = (m: number) => formatDistance(m, preferences.units);
  const t = (key: string) => i18n.t(`web.${key}`);
  const bindLabel = (e: HTMLElement, key: string) => i18n.paint(() => (e.textContent = t(key)));

  const panel = node("section", "horizon-panel");
  panel.hidden = true;
  i18n.paint(() => panel.setAttribute("aria-label", t("hz_title")));

  const head = node("button", "hz-head");
  head.type = "button";
  bindLabel(head, "hz_title");
  const body = node("div", "hz-body");
  const fold = (folded: boolean) => {
    body.hidden = folded;
    head.setAttribute("aria-expanded", String(!folded));
  };
  // Empieza plegado: la vista es lo primero.
  fold(true);
  head.addEventListener("click", () => fold(!body.hidden));

  // --- telescopio y refracción ---
  const focalRow = node("label", "param-row");
  const focalLabel = node("span");
  bindLabel(focalLabel, "hz_focal");
  const focalOutput = node("output");
  const focal = node("input");
  focal.type = "range";
  focal.min = "0";
  focal.max = "1000";
  // Escala logarítmica: cada tramo del control multiplica la focal por igual.
  const ratio = FOCAL_MAX_MM / FOCAL_MIN_MM;
  focal.addEventListener("input", () => {
    state.FocalMm = FOCAL_MIN_MM * ratio ** (Number(focal.value) / 1000);
    state.update();
  });
  focalRow.append(focalLabel, focalOutput, focal);

  const refractionRow = node("label", "param-row");
  const refractionLabel = node("span");
  bindLabel(refractionLabel, "hz_refraction");
  const refraction = node("select");
  for (const value of REFRACTIONS) {
    const option = node("option");
    option.value = value;
    i18n.paint(() => {
      option.textContent = value === "pt" ? t("hz_refr_pt") : value === "0" ? t("hz_refr_off") : `k = ${value}`;
    });
    refraction.append(option);
  }
  refraction.addEventListener("change", () => {
    state.Refraction = refraction.value;
    state.update();
  });
  refractionRow.append(refractionLabel, refraction);

  const horizonButton = node("button");
  horizonButton.type = "button";
  bindLabel(horizonButton, "hz_look");

  const flat = () => state.WorldShape !== "sphere";
  const currentView = () =>
    shapeView(
      { shape: state.WorldShape, lat: state.ObserverLat, lng: state.ObserverLong, heading: state.WalkHeading },
      state.WalkAltitude,
      refractionCoefficient(state.Refraction, state.Pressure, state.Temperature),
    );

  horizonButton.addEventListener("click", () => {
    state.WalkPitch = (-currentView().refractedDip * 180) / Math.PI;
    state.FocalMm = 300;
    state.update();
  });

  const legend = node("ul", "hz-legend");
  for (const [className, key] of [
    ["eye", "hz_line_eye"],
    ["geometric", "hz_line_geometric"],
    ["refracted", "hz_line_refracted"],
  ] as const) {
    const li = node("li", className);
    bindLabel(li, key);
    legend.append(li);
  }

  // Disco y rectángulo tienen sus propias cuentas: suelo plano hasta el borde.
  const flatNote = node("p", "hz-flat");
  bindLabel(flatNote, "horizon_flat_note");
  body.append(flatNote, focalRow, refractionRow, horizonButton, legend);

  // --- objetivos ---
  const fields = TARGETS.map((keys, i) => {
    const box = node("fieldset", "hz-target");
    const legend = node("legend");
    i18n.paint(() => (legend.textContent = `${t("hz_target")} ${i + 1}`));

    const entry = (key: string, field: typeof distanceField) => {
      const labelKey = node("label");
      const text = node("span");
      i18n.paint(() => (text.textContent = `${t(key)} (${field(preferences.units).unit})`));
      const control = node("input");
      control.type = "number";
      control.min = "0";
      control.step = "any";
      labelKey.append(text, control);
      return { caption: labelKey, control };
    };
    const distance = entry("hz_distance", distanceField);
    const high = entry("hz_height", heightField);
    distance.control.addEventListener("change", () => {
      state[keys.distance] = Number(distance.control.value) * distanceField(preferences.units).meters;
      state.update();
    });
    high.control.addEventListener("change", () => {
      state[keys.high] = Number(high.control.value) * heightField(preferences.units).meters;
      state.update();
    });

    const aim = node("button");
    aim.type = "button";
    bindLabel(aim, "hz_aim");
    aim.addEventListener("click", () => {
      if (state[keys.distance] <= 0) return;
      const canvasHost = document.getElementById("canvas-host");
      const aspect = canvasHost ? canvasHost.clientWidth / Math.max(canvasHost.clientHeight, 1) : 1.6;
      const framing = frameTarget(state[keys.distance], state[keys.high], currentView(), aspect);
      state.WalkHeading = TARGET_AZIMUTH[i]!;
      state.WalkPitch = framing.pitchAngle;
      state.FocalMm = framing.focal;
      state.update();
    });
    const result = node("p", "hz-result");
    box.append(legend, distance.caption, high.caption, aim, result);
    body.append(box);
    return { keys: keys, distance: distance.control, high: high.control, result: result };
  });

  // --- datos y fórmulas, plegados ---
  const collapsible = (key: string) => {
    const details = node("details", "hz-details");
    const summaryNode = node("summary");
    bindLabel(summaryNode, key);
    details.append(summaryNode);
    body.append(details);
    return details;
  };
  const table = node("dl", "hz-data");
  collapsible("hz_data").append(table);
  const formulaBox = collapsible("hz_formulas");
  const list = node("ul", "hz-formulas");
  const credit = node("p", "hz-credit");
  const link = node("a");
  link.href = SOURCE_URL;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "Walter Bislin";
  const creditText = node("span");
  bindLabel(creditText, "hz_credit");
  credit.append(creditText, " ", link);
  formulaBox.append(list, credit);

  panel.append(head, body);
  root.append(panel);

  const paint = () => {
    panel.hidden = !state.HorizonMode;
    document.body.classList.toggle("horizon-mode", state.HorizonMode);
    if (!state.HorizonMode) return;
    const v = currentView();
    flatNote.hidden = !flat();
    refractionRow.hidden = flat();
    // Las tres líneas solo se distinguen en el globo.
    panel.querySelector<HTMLElement>(".hz-legend")!.hidden = flat();

    focalOutput.textContent = `${Math.round(state.FocalMm)} mm`;
    focal.value = String((Math.log(state.FocalMm / FOCAL_MIN_MM) / Math.log(ratio)) * 1000);
    refraction.value = state.Refraction;

    const rows: Array<[string, string]> = flat()
      ? [
          [t("hz_eye"), height(state.WalkAltitude)],
          [t("hz_edge"), span(v.distance)],
          [t("hz_dip"), `${v.refractedDip.toExponential(2)} rad`],
          [t("hz_sight"), span(v.sightDrop)],
        ]
      : [
          [t("hz_eye"), height(state.WalkAltitude)],
          [t("p_temperature"), formatTemperature(state.Temperature, preferences.temperature)],
          ["k", v.k.toFixed(3)],
          ["R′", span(v.radius)],
          [t("hz_dip"), `${degreesText(v.refractedDip)} (${t("hz_geometric")} ${degreesText(v.geometricDip)})`],
          [t("hz_horizon_dist"), `${span(v.distance)} (${t("hz_geometric")} ${span(v.geometricDistance)})`],
          [t("hz_sight"), span(v.sightDrop)],
          [t("hz_horizon_drop"), span(v.drop)],
        ];

    for (const [i, field] of fields.entries()) {
      const distance = state[field.keys.distance];
      const high = state[field.keys.high];
      const rounded = (x: number) => String(Math.round(x * 100) / 100);
      if (document.activeElement !== field.distance) {
        field.distance.value = rounded(distance / distanceField(preferences.units).meters);
      }
      if (document.activeElement !== field.high) field.high.value = rounded(high / heightField(preferences.units).meters);
      if (distance <= 0) {
        field.result.textContent = t("hz_no_target");
        continue;
      }
      const o = targetData(distance, high, v);
      field.result.textContent = `${t("hz_hidden")} ${height(o.objHidden)} · ${t("hz_visible")} ${height(high - o.objHidden)}`;
      if (!flat()) rows.push(
        [`${i + 1} · ${t("hz_drop")}`, span(o.objDropFromObsSurf)],
        [`${i + 1} · ${t("hz_bulge")}`, span(o.bulge)],
        [`${i + 1} · ${t("hz_lift")}`, span(o.objLiftAbs)],
      );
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

    const k = v.k.toFixed(3);
    const Rr = "R′";
    /** α o d/R′ dentro de un coseno, con su paréntesis. */
    const cos = (...of: Term[]) => row("cos", "(", ...of, ")");
    const alpha = [t("hz_dip"), math("α", "=", "arctan", frac("h", "D"))] as [string, MathMLElement];
    // D: del observador al borde con rumbo A (r, distancia al polo norte; R, radio).
    const edge: Array<[string, MathMLElement]> =
      state.WorldShape === "disc"
        ? [[t("hz_edge"), math("D", "=", "r", "·", "cos", "A", "+", sqrt(sup("R", "2"), "−", sup("r", "2"), sup("sin", "2"), "A"))]]
        : [[t("hz_edge"), math("D", "=", "min", "(", frac(row("X", "−", "x"), row("sin", "A")), words(", "), frac(row("Z", "−", "z"), row("cos", "A")), ")")]];
    const globe: Array<[string, MathMLElement]> = [
      ["", math("k", "=", "503", "·", frac("P", sup("T", "2")), "·", "(", "0.0343", "+", frac("dT", "dh"), ")", "=", k)],
      ["", math(Rr, "=", frac("R", row("1", "−", "k")), "=", words(span(v.radius)))],
      [t("hz_dip"), math("α", "=", "arccos", frac(Rr, row(Rr, "+", "h")), "=", words(degreesText(v.refractedDip)))],
      [t("hz_horizon_dist"), math("s", "=", Rr, "·", "α", "=", words(span(v.distance)))],
      [t("hz_drop"), math(Rr, "·", "(", "1", "−", cos(frac("d", Rr)), ")")],
      [t("hz_bulge"), math(Rr, "·", "(", "1", "−", sqrt("1", "−", sup("sin", "2"), frac("d", row("2", Rr))), ")")],
      [t("hz_hidden"), math(Rr, "·", frac(row("1", "−", cos("β")), cos("β")), words(", "), "β", "=", frac("d", Rr), "−", "α")],
    ];
    const formulas = flat() ? [...edge, alpha] : globe;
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
}
