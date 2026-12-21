/**
 * date-bar.ts — fecha y hora (`AAAA-MM-DD HH:MM`) con reproducir/pausa, en UTC o
 * en la zona elegida con el selector de al lado. Cada campo se escribe o se sube
 * y baja con sus botones (o las flechas). El tiempo del simulador sigue en UTC.
 */

import { DATE_FIELDS, stepDate, toParts, withField, type DateField } from "../core/dates";
import { FIXED_OFFSETS, fixedId, fromZoneDate, LOCAL_ZONE, NAMED_ZONES, toZoneDate, UTC_ZONE, zoneLabel } from "../core/zones";
import type { SimState } from "../sim/state";
import { zone } from "../sim/zone";
import { bindLabel, button, holdButton, node } from "./dom";
import type { I18n } from "./i18n";

const SEPARATOR: Record<DateField, string> = { year: "", month: "-", day: "-", hour: " ", minute: ":" };

export function createDateBar(state: SimState, i18n: I18n, playButton: HTMLButtonElement): { box: HTMLElement; refresh(): void } {
  const box = node("div", "date-bar");
  box.setAttribute("role", "group");
  i18n.paint(() => box.setAttribute("aria-label", i18n.t("web.date_bar")));
  box.append(playButton);

  // La hora de pared de la zona elegida, escrita como si fuera UTC.
  const wall = () => toZoneDate(state.DateTime, zone.id);
  const step = (field: DateField, direction: 1 | -1) => {
    state.DateTime = fromZoneDate(stepDate(wall(), field, direction), zone.id);
    state.update();
  };

  const inputs = DATE_FIELDS.map((field) => {
    if (SEPARATOR[field]) {
      const gap = node("span", "date-gap");
      gap.textContent = SEPARATOR[field];
      box.append(gap);
    }
    const column = node("div", `date-field ${field}`);
    const arrow = (direction: 1 | -1) => {
      const b = button(direction === 1 ? "▲" : "▼");
      b.className = "date-step";
      i18n.paint(() => b.setAttribute("aria-label", `${i18n.t(`web.date_${field}`)} ${direction === 1 ? "+1" : "−1"}`));
      holdButton(b, () => step(field, direction));
      return b;
    };
    const input = node("input");
    input.inputMode = "numeric";
    input.maxLength = field === "year" ? 4 : 2;
    bindLabel(i18n, input, null, `date_${field}`);
    i18n.paint(() => input.setAttribute("aria-label", i18n.t(`web.date_${field}`)));
    input.addEventListener("focus", () => input.select());
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") input.blur();
      if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
      ev.preventDefault();
      step(field, ev.key === "ArrowUp" ? 1 : -1);
      input.value = text(field);
      input.select();
    });
    input.addEventListener("change", () => {
      const value = Number(input.value);
      if (input.value.trim() !== "" && Number.isInteger(value)) {
        state.DateTime = fromZoneDate(withField(wall(), field, value), zone.id);
        state.update();
      }
      input.value = text(field);
    });
    input.addEventListener("blur", () => (input.value = text(field)));
    column.append(arrow(1), input, arrow(-1));
    box.append(column);
    return input;
  });

  const picker = createZonePicker(state, i18n);
  box.append(picker);

  const text = (field: DateField) => String(toParts(wall())[field]).padStart(field === "year" ? 4 : 2, "0");

  const refresh = () => {
    paintZone(picker, state, i18n);
    DATE_FIELDS.forEach((field, i) => {
      const input = inputs[i]!;
      // Mientras se escribe en un campo, la reproducción no lo pisa.
      if (document.activeElement !== input) input.value = text(field);
    });
  };

  return { box, refresh };
}

/** Selector de zona: UTC, la del navegador, desfases fijos y zonas con nombre. */
function createZonePicker(state: SimState, i18n: I18n): HTMLSelectElement {
  const select = node("select", "date-zone");
  i18n.paint(() => {
    select.setAttribute("aria-label", i18n.t("web.zone_tip"));
    select.title = i18n.t("web.zone_tip");
  });
  const add = (parent: HTMLElement, value: string) => {
    const option = node("option");
    option.value = value;
    parent.append(option);
  };
  add(select, UTC_ZONE);
  add(select, LOCAL_ZONE);
  const fixed = node("optgroup");
  for (const minutes of FIXED_OFFSETS) add(fixed, fixedId(minutes));
  const named = node("optgroup");
  for (const id of NAMED_ZONES) add(named, id);
  select.append(fixed, named);
  i18n.paint(() => {
    fixed.label = i18n.t("web.zone_fixed");
    named.label = i18n.t("web.zone_named");
  });
  select.addEventListener("change", () => {
    zone.set(select.value);
    state.update();
  });
  // El horario de verano depende de la fecha: se rotula al abrir.
  const label = () => paintZone(select, state, i18n);
  select.addEventListener("focus", label);
  select.addEventListener("pointerdown", label);
  zone.on(label);
  i18n.paint(label);
  return select;
}

function paintZone(select: HTMLSelectElement, state: SimState, i18n: I18n): void {
  const t = state.DateTime;
  for (const option of select.querySelectorAll("option")) {
    const id = option.value;
    if (id === UTC_ZONE || id.startsWith("UTC")) option.textContent = id;
    else if (id === LOCAL_ZONE) option.textContent = `${i18n.t("web.zone_local")} (${zoneLabel(id, t)})`;
    else option.textContent = `${(id.split("/").pop() ?? id).replace(/_/g, " ")} (${zoneLabel(id, t)})`;
  }
  select.value = zone.id;
}

