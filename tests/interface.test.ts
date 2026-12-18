import { describe, expect, it } from "vitest";
import csvAleman from "../i18n/de.csv?raw";
import csvDemo from "../i18n/demo.csv?raw";
import csvUi from "../i18n/ui.csv?raw";
import csvWeb from "../i18n/web.csv?raw";
import { SECTIONS } from "../ui/tutorial";
import { joystickVector } from "../ui/joystick";
import { createI18n, initialLanguage, textTable } from "../ui/i18n";

describe("interfaz", () => {
  it("cada texto de la web tiene español e inglés", () => {
    const table = textTable([csvWeb]);
    expect(table.size).toBeGreaterThan(50);
    for (const [key, row] of table) expect(row.es && row.en, key).toBeTruthy();
  });

  it("el alemán cubre la web y las demos sin claves huérfanas", () => {
    const base = textTable([csvUi, csvDemo, csvWeb]);
    const german = textTable([csvAleman]);
    for (const key of textTable([csvWeb, csvDemo]).keys()) expect(german.get(key)?.de, key).toBeTruthy();
    for (const key of german.keys()) {
      if (!key.startsWith("preset.")) expect(base.has(key), key).toBe(true);
    }
  });

  it("repinta al cambiar de idioma", () => {
    const i18n = createI18n(textTable([csvWeb]));
    let seen = "";
    i18n.paint(() => (seen = i18n.t("web.close")));
    expect(seen).toBe("Cerrar");
    i18n.setLanguage("en");
    expect(seen).toBe("Close");
  });

  it("elige idioma por la URL y, si no, por el navegador", () => {
    expect(initialLanguage("?lang=en", "es-ES")).toBe("en");
    expect(initialLanguage("", "es-ES")).toBe("es");
    expect(initialLanguage("", "de-DE")).toBe("de");
    expect(initialLanguage("", "fr-FR")).toBe("en");
  });

  it("la palanca da como mucho módulo 1 y arriba es avanzar", () => {
    expect(joystickVector(0, -50, 50)).toEqual({ forward: 1, strafe: 0 });
    expect(joystickVector(25, 0, 50)).toEqual({ forward: 0, strafe: 0.5 });
    const far = joystickVector(300, 400, 50);
    expect(Math.hypot(far.forward, far.strafe)).toBeCloseTo(1);
  });

  it("el tutorial explica solo claves que existen en los tres idiomas", () => {
    const table = textTable([csvUi, csvWeb, csvAleman]);
    const keys = SECTIONS.flatMap((s) => [s.key, ...s.items.flatMap((a) => [a, `${a}_text`])]);
    for (const key of ["tut_title", "tut_subtitle", "tut_close", "tut_close_hint", "web.tutorial", "web.tutorial_tip", ...keys]) {
      const row = table.get(key);
      expect(row?.es && row?.en && row?.de, key).toBeTruthy();
    }
  });
});
