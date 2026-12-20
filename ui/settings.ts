/**
 * settings.ts — los menús «Atajos» y «Preferencias»: idioma, unidades, temperatura y tema a la vista
 * (sin ciclar a ciegas) y el acceso al tutorial.
 */

import { THOUSANDS } from "../core/coords";
import { TEMPERATURE_SCALES, SYSTEMS } from "../core/units";
import { button, node, bindLabel, segmented } from "./dom";
import type { Preferences } from "./preferences";
import { saveLanguage, LANGUAGES, type I18n } from "./i18n";
import { setTheme } from "./tokens";
import { isMuted, setMuted } from "../world/sound";

/** Cada idioma se escribe en sí mismo. */
const LANGUAGE_NAME = { es: "Español", en: "English", de: "Deutsch" } as const;

export interface SettingsOptions {
  i18n: I18n;
  preferences: Preferences;
  onOpenTutorial(): void;
  /** Cierra el menú al abrir un panel. */
  close(): void;
}

/** Atajos de teclado, con su propio botón en la barra inferior. */
export function createShortcutList(panel: HTMLElement, i18n: I18n): void {
  // Atajos de teclado estilo videojuego: aquí se pueden consultar sin ensuciar la escena.
  const shortcuts = node("section", "shortcuts");
  const title = node("h3", "caption");
  bindLabel(i18n, title, "shortcuts");
  const shortcutList = node("dl", "shortcut-list");
  // La tecla: literal (E, WASD, L…) o una clave de idioma (key:key_jump → Espacio/Space/Leertaste).
  const SHORTCUTS: Array<[string, string]> = [
    ["E", "sc_explore"],
    ["WASD", "sc_move"],
    ["key:key_mouse", "sc_camera"],
    ["key:key_jump", "sc_jump"],
    ["key:key_turbo", "sc_turbo"],
    ["key:key_click", "sc_laser"],
    ["B", "sc_binoculars"],
    ["V", "sc_eyes"],
    ["M", "sc_sound"],
    ["G", "sc_geometry"],
    ["key:key_scroll", "sc_zoom"],
  ];
  const shortcutKeys: Array<[HTMLElement, string]> = [];
  for (const [key, label] of SHORTCUTS) {
    const dt = node("dt");
    const kbd = node("kbd");
    shortcutKeys.push([kbd, key]);
    dt.append(kbd);
    const dd = node("dd");
    bindLabel(i18n, dd, label);
    shortcutList.append(dt, dd);
  }
  i18n.paint(() => {
    for (const [kbd, key] of shortcutKeys) kbd.textContent = key.startsWith("key:") ? i18n.t(`web.${key.slice(4)}`) : key;
  });
  shortcuts.append(title, shortcutList);
  panel.append(shortcuts);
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

  const sound = segmented(["on", "off"] as const, (value) => {
    setMuted(value === "off");
    markSound();
  });
  bindLabel(i18n, sound.buttons.on, "sound_on");
  bindLabel(i18n, sound.buttons.off, "sound_off");
  const markSound = () => sound.markActive(isMuted() ? "off" : "on");
  markSound();
  group("sound", sound.box);
  // La tecla M también silencia: al abrir el menú se vuelve a marcar.
  panel.addEventListener("pointerenter", markSound);

  const credit = node("a", "credit-link");
  credit.href = "https://github.com/tilezen/joerd/blob/master/docs/attribution.md";
  credit.target = "_blank";
  credit.rel = "noreferrer";
  credit.textContent = "Terrain Tiles · Mapzen / AWS";
  panel.append(credit);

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
