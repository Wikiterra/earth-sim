/**
 * settings.ts — el menú «Más»: idioma, unidades, temperatura y tema a la vista
 * (sin ciclar a ciegas) y el acceso al tutorial.
 */

import { THOUSANDS } from "../core/coords";
import { TEMPERATURE_SCALES, SYSTEMS } from "../core/units";
import { button, node, bindLabel, segmented } from "./dom";
import type { Preferences } from "./preferences";
import { saveLanguage, LANGUAGES, type I18n } from "./i18n";
import { setTheme } from "./tokens";

/** Cada idioma se escribe en sí mismo. */
const LANGUAGE_NAME = { es: "Español", en: "English", de: "Deutsch" } as const;

export interface SettingsOptions {
  i18n: I18n;
  preferences: Preferences;
  onOpenTutorial(): void;
  /** Cierra el menú al abrir un panel. */
  close(): void;
}

export function createSettingsMenu(panel: HTMLElement, options: SettingsOptions): void {
  const { i18n, preferences } = options;

  const group = (key: string, control: HTMLElement) => {
    const section = node("section");
    const title = node("h3", "caption");
    bindLabel(i18n, title, key);
    i18n.paint(() => control.setAttribute("aria-label", i18n.t(`web.${key}`)));
    section.append(title, control);
    panel.append(section);
  };

  const language = segmented(LANGUAGES, (value) => {
    saveLanguage(value);
    i18n.setLanguage(value);
  });
  for (const value of LANGUAGES) {
    language.buttons[value].textContent = LANGUAGE_NAME[value];
    language.buttons[value].lang = value;
  }
  group("language", language.box);

  const units = segmented(SYSTEMS, (value) => preferences.setUnits(value));
  bindLabel(i18n, units.buttons.metric, "units_metric");
  bindLabel(i18n, units.buttons.imperial, "units_imperial");
  group("units", units.box);

  const temperature = segmented(TEMPERATURE_SCALES, (value) => preferences.setTemperature(value));
  temperature.buttons.K.textContent = "K";
  temperature.buttons.C.textContent = "°C";
  temperature.buttons.F.textContent = "°F";
  group("p_temperature", temperature.box);

  const thousands = segmented(THOUSANDS, (value) => preferences.setThousands(value));
  thousands.buttons.comma.textContent = "1,000.5";
  thousands.buttons.dot.textContent = "1.000,5";
  thousands.buttons.semicolon.textContent = "1;000.5";
  group("thousands", thousands.box);

  const theme = segmented(["light", "dark"] as const, (value) => {
    setTheme(value);
    markActive();
  });
  bindLabel(i18n, theme.buttons.light, "theme_light");
  bindLabel(i18n, theme.buttons.dark, "theme_dark");
  group("theme", theme.box);

  const actions = node("section", "settings-actions");
  for (const [key, help, icon, action] of [
    ["tutorial", "tutorial_tip", "?", options.onOpenTutorial],
  ] as const) {
    const b = button();
    i18n.paint(() => {
      b.textContent = `${icon}  ${i18n.t(`web.${key}`)}`;
      b.title = i18n.t(`web.${help}`);
    });
    b.addEventListener("click", () => {
      options.close();
      action();
    });
    actions.append(b);
  }
  panel.append(actions);

  const markActive = () => {
    language.markActive(i18n.language);
    units.markActive(preferences.units);
    temperature.markActive(preferences.temperature);
    thousands.markActive(preferences.thousands);
    theme.markActive(document.documentElement.style.colorScheme === "light" ? "light" : "dark");
  };
  i18n.paint(markActive);
}
