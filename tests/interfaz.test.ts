import { describe, expect, it } from "vitest";
import csvAleman from "../i18n/de.csv?raw";
import csvDemo from "../i18n/demo.csv?raw";
import csvUi from "../i18n/ui.csv?raw";
import csvWeb from "../i18n/web.csv?raw";
import { SECCIONES } from "../ui/tutorial";
import { vectorPalanca } from "../ui/palanca";
import { crearTextos, idiomaInicial, tablaTextos } from "../ui/textos";

describe("interfaz", () => {
  it("cada texto de la web tiene español e inglés", () => {
    const tabla = tablaTextos([csvWeb]);
    expect(tabla.size).toBeGreaterThan(50);
    for (const [clave, fila] of tabla) expect(fila.es && fila.en, clave).toBeTruthy();
  });

  it("el alemán cubre la web y las demos sin claves huérfanas", () => {
    const base = tablaTextos([csvUi, csvDemo, csvWeb]);
    const aleman = tablaTextos([csvAleman]);
    for (const clave of tablaTextos([csvWeb, csvDemo]).keys()) expect(aleman.get(clave)?.de, clave).toBeTruthy();
    for (const clave of aleman.keys()) {
      if (!clave.startsWith("preset.")) expect(base.has(clave), clave).toBe(true);
    }
  });

  it("repinta al cambiar de idioma", () => {
    const textos = crearTextos(tablaTextos([csvWeb]));
    let visto = "";
    textos.pintar(() => (visto = textos.t("web.close")));
    expect(visto).toBe("Cerrar");
    textos.cambiar("en");
    expect(visto).toBe("Close");
  });

  it("elige idioma por la URL y, si no, por el navegador", () => {
    expect(idiomaInicial("?lang=en", "es-ES")).toBe("en");
    expect(idiomaInicial("", "es-ES")).toBe("es");
    expect(idiomaInicial("", "de-DE")).toBe("de");
    expect(idiomaInicial("", "fr-FR")).toBe("en");
  });

  it("la palanca da como mucho módulo 1 y arriba es avanzar", () => {
    expect(vectorPalanca(0, -50, 50)).toEqual({ adelante: 1, lateral: 0 });
    expect(vectorPalanca(25, 0, 50)).toEqual({ adelante: 0, lateral: 0.5 });
    const lejos = vectorPalanca(300, 400, 50);
    expect(Math.hypot(lejos.adelante, lejos.lateral)).toBeCloseTo(1);
  });

  it("el tutorial explica solo claves que existen en los tres idiomas", () => {
    const tabla = tablaTextos([csvUi, csvWeb, csvAleman]);
    const claves = SECCIONES.flatMap((s) => [s.clave, ...s.apartados.flatMap((a) => [a, `${a}_text`])]);
    for (const clave of ["tut_title", "tut_subtitle", "tut_close", "tut_close_hint", "web.tutorial", "web.tutorial_tip", ...claves]) {
      const fila = tabla.get(clave);
      expect(fila?.es && fila?.en && fila?.de, clave).toBeTruthy();
    }
  });
});
