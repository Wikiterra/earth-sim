/**
 * params-panel.ts — panel de parámetros y estado.
 *
 * Los cuatro números que en Godot estaban en «Parámetros» (tamaño y altura del
 * domo, radio del domo personal y atmósfera), los rayos de la Tierra y el
 * estado: copiar y pegar el mismo JSON que «Copiar estado» de Godot.
 */

import { formatKilometers, formatTemperature } from "../core/units";
import { SimState } from "../sim/state";
import type { Preferences } from "./preferences";
import type { I18n } from "./i18n";

interface Control {
  key: "DomeSize" | "DomeHeight" | "RadiusSphere" | "Pressure" | "Temperature" | "MapRelief";
  text: string;
  min: number;
  max: number;
  step: number;
  format(value: number, preferences: Preferences): string;
}

const enKm = (v: number, p: Preferences) => formatKilometers(v, p.units);

const CONTROLS: Control[] = [
  { key: "MapRelief", text: "p_relief", min: 0, max: 40, step: 5, format: (v) => (v > 0 ? `${v.toFixed(0)}×` : "—") },
  { key: "DomeSize", text: "p_dome_size", min: 1, max: 5, step: 0.1, format: (v) => `${v.toFixed(1)}×` },
  { key: "DomeHeight", text: "p_dome_height", min: 2000, max: 20015, step: 100, format: enKm },
  { key: "RadiusSphere", text: "layer_pdome", min: 2000, max: 5000, step: 100, format: enKm },
  { key: "Pressure", text: "p_pressure", min: 500, max: 1100, step: 1, format: (v) => `${v.toFixed(0)} mbar` },
  { key: "Temperature", text: "p_temperature", min: 250, max: 310, step: 0.5, format: (v, p) => formatTemperature(v, p.temperature) },
];

/** Monta los controles dentro del menú que los despliega. */
export function createParamsPanel(root: HTMLElement, state: SimState, i18n: I18n, preferences: Preferences): void {
  const t = (key: string) => i18n.t(`web.${key}`);
  const bindLabel = (e: HTMLElement, key: string) => i18n.paint(() => (e.textContent = t(key)));
  const body = document.createElement("div");
  body.className = "params-content";

  const values = new Map<Control["key"], HTMLOutputElement>();
  for (const control of CONTROLS) {
    const row = document.createElement("label");
    row.className = "param-row";
    const title = document.createElement("span");
    bindLabel(title, control.text);
    const output = document.createElement("output");
    const range = document.createElement("input");
    range.type = "range";
    range.min = String(control.min);
    range.max = String(control.max);
    range.step = String(control.step);
    range.value = String(state[control.key]);
    range.addEventListener("input", () => {
      (state[control.key] as unknown as number) = Number(range.value);
      state.update();
    });
    values.set(control.key, output);
    row.append(title, output, range);
    body.append(row);
  }

  // Rayos de la Tierra (capa que en Godot se activa con RayTarget/RaySource).
  const raysHeading = document.createElement("h3");
  raysHeading.className = "caption";
  bindLabel(raysHeading, "p_rays");
  body.append(raysHeading);

  const targetRow = document.createElement("label");
  targetRow.className = "param-row row-check";
  const targetLabel = document.createElement("span");
  bindLabel(targetLabel, "p_ray_target");
  const targetCheck = document.createElement("input");
  targetCheck.type = "checkbox";
  targetCheck.checked = state.RayTarget >= 0.5;
  targetCheck.addEventListener("change", () => {
    state.RayTarget = targetCheck.checked ? 1 : 0;
    state.update();
  });
  targetRow.append(targetLabel, targetCheck);

  const sourceRow = document.createElement("label");
  sourceRow.className = "param-row";
  const sourceLabel = document.createElement("span");
  bindLabel(sourceLabel, "p_ray_source");
  const sourceSelect = document.createElement("select");
  for (const [value, key] of [
    ["0", "p_ray_sun"],
    ["1", "p_ray_moon"],
    ["2", "p_ray_star"],
  ] as const) {
    const option = document.createElement("option");
    option.value = value;
    bindLabel(option, key);
    sourceSelect.append(option);
  }
  sourceSelect.value = String(Math.round(state.RaySource));
  sourceSelect.addEventListener("change", () => {
    state.RaySource = Number(sourceSelect.value);
    state.update();
  });
  sourceRow.append(sourceLabel, sourceSelect);

  const manyRow = document.createElement("label");
  manyRow.className = "param-row row-check";
  const manyLabel = document.createElement("span");
  bindLabel(manyLabel, "p_many_rays");
  const manyCheck = document.createElement("input");
  manyCheck.type = "checkbox";
  manyCheck.checked = state.ShowManyRays;
  manyCheck.addEventListener("change", () => {
    state.ShowManyRays = manyCheck.checked;
    state.update();
  });
  manyRow.append(manyLabel, manyCheck);

  const curveRow = document.createElement("label");
  curveRow.className = "param-row";
  const curveLabel = document.createElement("span");
  bindLabel(curveLabel, "p_ray_curv");
  const curveOutput = document.createElement("output");
  const curveRange = document.createElement("input");
  curveRange.type = "range";
  curveRange.min = "0.5";
  curveRange.max = "2";
  curveRange.step = "0.05";
  curveRange.value = String(state.RayParameter);
  curveRange.addEventListener("input", () => {
    state.RayParameter = Number(curveRange.value);
    state.update();
  });
  curveRow.append(curveLabel, curveOutput, curveRange);

  const paintRays = () => {
    targetCheck.checked = state.RayTarget >= 0.5;
    sourceSelect.value = String(Math.round(state.RaySource));
    manyCheck.checked = state.ShowManyRays;
    curveRange.value = String(state.RayParameter);
    curveOutput.textContent = `${state.RayParameter.toFixed(2)}×`;
  };
  body.append(targetRow, sourceRow, manyRow, curveRow);

  // El estado va en la URL: basta copiarla. Aquí solo se vuelve al de partida.
  const resetButton = document.createElement("button");
  resetButton.type = "button";
  resetButton.className = "reset";
  bindLabel(resetButton, "reset");
  resetButton.addEventListener("click", () => {
    state.apply(new SimState().toJSON());
  });

  body.append(resetButton);
  root.append(body);

  const paint = () => {
    for (const control of CONTROLS) {
      const output = values.get(control.key);
      if (output) output.textContent = control.format(Number(state[control.key]), preferences);
    }
    paintRays();
  };
  state.on(paint);
  i18n.paint(paint);
}
