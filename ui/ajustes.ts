/**
 * ajustes.ts — el menú «Más»: idioma, unidades, temperatura y tema a la vista
 * (sin ciclar a ciegas) y los accesos a parámetros y tutorial.
 */

import { ESCALAS_TEMPERATURA, SISTEMAS } from "../core/unidades";
import { boton, nodo, rotular, segmentado } from "./dom";
import type { Preferencias } from "./preferencias";
import { guardarIdioma, IDIOMAS, type Textos } from "./textos";
import { ponerTema } from "./tokens";

/** Cada idioma se escribe en sí mismo. */
const NOMBRE_IDIOMA = { es: "Español", en: "English", de: "Deutsch" } as const;

export interface OpcionesAjustes {
  textos: Textos;
  preferencias: Preferencias;
  alAbrirParametros(): void;
  alAbrirTutorial(): void;
  /** Cierra el menú al abrir un panel. */
  cerrar(): void;
}

export function crearAjustes(panel: HTMLElement, opciones: OpcionesAjustes): void {
  const { textos, preferencias } = opciones;

  const grupo = (clave: string, control: HTMLElement) => {
    const seccion = nodo("section");
    const titulo = nodo("h3", "rotulo");
    rotular(textos, titulo, clave);
    textos.pintar(() => control.setAttribute("aria-label", textos.t(`web.${clave}`)));
    seccion.append(titulo, control);
    panel.append(seccion);
  };

  const idioma = segmentado(IDIOMAS, (valor) => {
    guardarIdioma(valor);
    textos.cambiar(valor);
  });
  for (const valor of IDIOMAS) {
    idioma.botones[valor].textContent = NOMBRE_IDIOMA[valor];
    idioma.botones[valor].lang = valor;
  }
  grupo("language", idioma.caja);

  const unidades = segmentado(SISTEMAS, (valor) => preferencias.ponerUnidades(valor));
  rotular(textos, unidades.botones.metrico, "units_metric");
  rotular(textos, unidades.botones.imperial, "units_imperial");
  grupo("units", unidades.caja);

  const temperatura = segmentado(ESCALAS_TEMPERATURA, (valor) => preferencias.ponerTemperatura(valor));
  temperatura.botones.K.textContent = "K";
  temperatura.botones.C.textContent = "°C";
  temperatura.botones.F.textContent = "°F";
  grupo("p_temperature", temperatura.caja);

  const tema = segmentado(["claro", "oscuro"] as const, (valor) => {
    ponerTema(valor);
    marcar();
  });
  rotular(textos, tema.botones.claro, "theme_light");
  rotular(textos, tema.botones.oscuro, "theme_dark");
  grupo("theme", tema.caja);

  const acciones = nodo("section", "acciones-ajustes");
  for (const [clave, ayuda, icono, accion] of [
    ["params", "params_tip", "⚙", opciones.alAbrirParametros],
    ["tutorial", "tutorial_tip", "?", opciones.alAbrirTutorial],
  ] as const) {
    const b = boton();
    textos.pintar(() => {
      b.textContent = `${icono}  ${textos.t(`web.${clave}`)}`;
      b.title = textos.t(`web.${ayuda}`);
    });
    b.addEventListener("click", () => {
      opciones.cerrar();
      accion();
    });
    acciones.append(b);
  }
  panel.append(acciones);

  const marcar = () => {
    idioma.marcar(textos.idioma);
    unidades.marcar(preferencias.unidades);
    temperatura.marcar(preferencias.temperatura);
    tema.marcar(document.documentElement.style.colorScheme === "light" ? "claro" : "oscuro");
  };
  textos.pintar(marcar);
}
