/**
 * date-bar.ts — fecha y hora UTC (`AAAA-MM-DD HH:MM`) con reproducir/pausa.
 * Cada campo se escribe o se sube y baja con sus botones (o las flechas).
 */

import { DATE_FIELDS, stepDate, toParts, withField, type DateField } from "../core/dates";
import type { SimState } from "../sim/state";
import { bindLabel, button, holdButton, node } from "./dom";
import type { I18n } from "./i18n";

const SEPARATOR: Record<DateField, string> = { year: "", month: "-", day: "-", hour: " ", minute: ":" };

export function createDateBar(state: SimState, i18n: I18n, playButton: HTMLButtonElement): { box: HTMLElement; refresh(): void } {
  const box = node("div", "date-bar");
  box.setAttribute("role", "group");
  i18n.paint(() => box.setAttribute("aria-label", i18n.t("web.date_bar")));
  box.append(playButton);

  const step = (field: DateField, direction: 1 | -1) => {
    state.DateTime = stepDate(state.DateTime, field, direction);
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
        state.DateTime = withField(state.DateTime, field, value);
        state.update();
      }
      input.value = text(field);
    });
    input.addEventListener("blur", () => (input.value = text(field)));
    column.append(arrow(1), input, arrow(-1));
    box.append(column);
    return input;
  });

  const zone = node("span", "date-zone");
  zone.textContent = "UTC";
  box.append(zone);

  const text = (field: DateField) => String(toParts(state.DateTime)[field]).padStart(field === "year" ? 4 : 2, "0");

  const refresh = () => {
    DATE_FIELDS.forEach((field, i) => {
      const input = inputs[i]!;
      // Mientras se escribe en un campo, la reproducción no lo pisa.
      if (document.activeElement !== input) input.value = text(field);
    });
  };

  return { box, refresh };
}
