import { describe, expect, it } from "vitest";
import csvWeb from "../i18n/web.csv?raw";
import { vectorPalanca } from "../ui/palanca";
import { crearTextos, idiomaInicial, tablaTextos } from "../ui/textos";

describe("interfaz", () => {
  it("cada texto de la web tiene español e inglés", () => {
    const tabla = tablaTextos([csvWeb]);
    expect(tabla.size).toBeGreaterThan(50);
    for (const [clave, fila] of tabla) expect(fila.es && fila.en, clave).toBeTruthy();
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
    expect(idiomaInicial("", "de-DE")).toBe("en");
  });

  it("la palanca da como mucho módulo 1 y arriba es avanzar", () => {
    expect(vectorPalanca(0, -50, 50)).toEqual({ adelante: 1, lateral: 0 });
    expect(vectorPalanca(25, 0, 50)).toEqual({ adelante: 0, lateral: 0.5 });
    const lejos = vectorPalanca(300, 400, 50);
    expect(Math.hypot(lejos.adelante, lejos.lateral)).toBeCloseTo(1);
  });
});
