/**
 * panel-horizonte.ts — controles y datos del modo Horizonte.
 *
 * El panel empieza plegado para no tapar la escena; dentro, el telescopio, la
 * refracción y los objetivos, y en otro nivel los datos y las fórmulas.
 */

import {
  coeficienteRefraccion,
  datosObjetivo,
  datosVista,
  encuadrarObjetivo,
  FOCAL_MAX_MM,
  FOCAL_MIN_MM,
  REFRACCIONES,
} from "../core/vista-horizonte";
import { RADIO_TIERRA_M } from "../core/physics";
import { campoAltura, campoDistancia, textoAltura, textoDistancia, textoTemperatura } from "../core/unidades";
import type { Estado } from "../sim/estado";
import { ACIMUT_OBJETIVO } from "../world/paisaje";
import { nodo } from "./dom";
import type { Preferencias } from "./preferencias";
import type { Textos } from "./textos";

const OBJETIVOS = [
  { distancia: "TargetDistance", alto: "TargetHeight" },
  { distancia: "Target2Distance", alto: "Target2Height" },
] as const;

const FUENTE = "https://walter.bislins.ch/bloge/index.asp?page=Advanced+Earth+Curvature+Calculator";

const grados = (rad: number) => `${((rad * 180) / Math.PI).toFixed(3)}°`;

export function crearPanelHorizonte(
  raiz: HTMLElement,
  estado: Estado,
  textos: Textos,
  preferencias: Preferencias,
): void {
  const altura = (m: number) => textoAltura(m, preferencias.unidades);
  const largo = (m: number) => textoDistancia(m, preferencias.unidades);
  const t = (clave: string) => textos.t(`web.${clave}`);
  const rotular = (e: HTMLElement, clave: string) => textos.pintar(() => (e.textContent = t(clave)));

  const panel = nodo("section", "panel-horizonte");
  panel.hidden = true;
  textos.pintar(() => panel.setAttribute("aria-label", t("hz_title")));

  const cabeza = nodo("button", "hz-cabeza");
  cabeza.type = "button";
  rotular(cabeza, "hz_title");
  const cuerpo = nodo("div", "hz-cuerpo");
  const plegar = (plegado: boolean) => {
    cuerpo.hidden = plegado;
    cabeza.setAttribute("aria-expanded", String(!plegado));
  };
  // Empieza plegado: la vista es lo primero.
  plegar(true);
  cabeza.addEventListener("click", () => plegar(!cuerpo.hidden));

  // --- telescopio y refracción ---
  const filaFocal = nodo("label", "fila-parametro");
  const focalTexto = nodo("span");
  rotular(focalTexto, "hz_focal");
  const focalSalida = nodo("output");
  const focal = nodo("input");
  focal.type = "range";
  focal.min = "0";
  focal.max = "1000";
  // Escala logarítmica: cada tramo del control multiplica la focal por igual.
  const razon = FOCAL_MAX_MM / FOCAL_MIN_MM;
  focal.addEventListener("input", () => {
    estado.FocalMm = FOCAL_MIN_MM * razon ** (Number(focal.value) / 1000);
    estado.update();
  });
  filaFocal.append(focalTexto, focalSalida, focal);

  const filaRefraccion = nodo("label", "fila-parametro");
  const refraccionTexto = nodo("span");
  rotular(refraccionTexto, "hz_refraction");
  const refraccion = nodo("select");
  for (const valor of REFRACCIONES) {
    const opcion = nodo("option");
    opcion.value = valor;
    textos.pintar(() => {
      opcion.textContent = valor === "pt" ? t("hz_refr_pt") : valor === "0" ? t("hz_refr_off") : `k = ${valor}`;
    });
    refraccion.append(opcion);
  }
  refraccion.addEventListener("change", () => {
    estado.Refraction = refraccion.value;
    estado.update();
  });
  filaRefraccion.append(refraccionTexto, refraccion);

  const botonHorizonte = nodo("button");
  botonHorizonte.type = "button";
  rotular(botonHorizonte, "hz_look");

  const vistaActual = () =>
    datosVista(estado.WalkAltitude, coeficienteRefraccion(estado.Refraction, estado.Pressure, estado.Temperature));

  botonHorizonte.addEventListener("click", () => {
    estado.WalkPitch = (-vistaActual().dipRefractado * 180) / Math.PI;
    estado.FocalMm = 300;
    estado.update();
  });

  const leyenda = nodo("ul", "hz-leyenda");
  for (const [clase, clave] of [
    ["ojo", "hz_line_eye"],
    ["geometrico", "hz_line_geometric"],
    ["refractado", "hz_line_refracted"],
  ] as const) {
    const li = nodo("li", clase);
    rotular(li, clave);
    leyenda.append(li);
  }

  cuerpo.append(filaFocal, filaRefraccion, botonHorizonte, leyenda);

  // --- objetivos ---
  const campos = OBJETIVOS.map((claves, i) => {
    const caja = nodo("fieldset", "hz-objetivo");
    const leyenda = nodo("legend");
    textos.pintar(() => (leyenda.textContent = `${t("hz_target")} ${i + 1}`));

    const entrada = (clave: string, campo: typeof campoDistancia) => {
      const etiqueta = nodo("label");
      const texto = nodo("span");
      textos.pintar(() => (texto.textContent = `${t(clave)} (${campo(preferencias.unidades).unidad})`));
      const control = nodo("input");
      control.type = "number";
      control.min = "0";
      control.step = "any";
      etiqueta.append(texto, control);
      return { etiqueta, control };
    };
    const distancia = entrada("hz_distance", campoDistancia);
    const alto = entrada("hz_height", campoAltura);
    distancia.control.addEventListener("change", () => {
      estado[claves.distancia] = Number(distancia.control.value) * campoDistancia(preferencias.unidades).metros;
      estado.update();
    });
    alto.control.addEventListener("change", () => {
      estado[claves.alto] = Number(alto.control.value) * campoAltura(preferencias.unidades).metros;
      estado.update();
    });

    const apuntar = nodo("button");
    apuntar.type = "button";
    rotular(apuntar, "hz_aim");
    apuntar.addEventListener("click", () => {
      if (estado[claves.distancia] <= 0) return;
      const lienzo = document.getElementById("lienzo");
      const aspecto = lienzo ? lienzo.clientWidth / Math.max(lienzo.clientHeight, 1) : 1.6;
      const encuadre = encuadrarObjetivo(estado[claves.distancia], estado[claves.alto], vistaActual(), aspecto);
      estado.WalkHeading = ACIMUT_OBJETIVO[i]!;
      estado.WalkPitch = encuadre.cabeceo;
      estado.FocalMm = encuadre.focal;
      estado.update();
    });
    const resultado = nodo("p", "hz-resultado");
    caja.append(leyenda, distancia.etiqueta, alto.etiqueta, apuntar, resultado);
    cuerpo.append(caja);
    return { claves, distancia: distancia.control, alto: alto.control, resultado };
  });

  // --- datos y fórmulas, plegados ---
  const plegable = (clave: string) => {
    const detalle = nodo("details", "hz-detalle");
    const resumen = nodo("summary");
    rotular(resumen, clave);
    detalle.append(resumen);
    cuerpo.append(detalle);
    return detalle;
  };
  const tabla = nodo("dl", "hz-datos");
  plegable("hz_data").append(tabla);
  const formulas = plegable("hz_formulas");
  const lista = nodo("ul", "hz-formulas");
  const credito = nodo("p", "hz-credito");
  const enlace = nodo("a");
  enlace.href = FUENTE;
  enlace.target = "_blank";
  enlace.rel = "noopener";
  enlace.textContent = "Walter Bislin";
  const creditoTexto = nodo("span");
  rotular(creditoTexto, "hz_credit");
  credito.append(creditoTexto, " ", enlace);
  formulas.append(lista, credito);

  panel.append(cabeza, cuerpo);
  raiz.append(panel);

  const pintar = () => {
    panel.hidden = !estado.HorizonMode;
    document.body.classList.toggle("modo-horizonte", estado.HorizonMode);
    if (!estado.HorizonMode) return;
    const v = vistaActual();

    focalSalida.textContent = `${Math.round(estado.FocalMm)} mm`;
    focal.value = String((Math.log(estado.FocalMm / FOCAL_MIN_MM) / Math.log(razon)) * 1000);
    refraccion.value = estado.Refraction;

    const filas: Array<[string, string]> = [
      [t("hz_eye"), altura(estado.WalkAltitude)],
      [t("p_temperature"), textoTemperatura(estado.Temperature, preferencias.temperatura)],
      ["k", v.k.toFixed(3)],
      ["R′", largo(v.radio)],
      [t("hz_dip"), `${grados(v.dipRefractado)} (${t("hz_geometric")} ${grados(v.dipGeometrico)})`],
      [t("hz_horizon_dist"), `${largo(v.distancia)} (${t("hz_geometric")} ${largo(v.distanciaGeometrica)})`],
      [t("hz_sight"), largo(v.visual)],
      [t("hz_horizon_drop"), largo(v.caida)],
    ];

    for (const [i, campo] of campos.entries()) {
      const distancia = estado[campo.claves.distancia];
      const alto = estado[campo.claves.alto];
      const redondo = (x: number) => String(Math.round(x * 100) / 100);
      if (document.activeElement !== campo.distancia) {
        campo.distancia.value = redondo(distancia / campoDistancia(preferencias.unidades).metros);
      }
      if (document.activeElement !== campo.alto) campo.alto.value = redondo(alto / campoAltura(preferencias.unidades).metros);
      if (distancia <= 0) {
        campo.resultado.textContent = t("hz_no_target");
        continue;
      }
      const o = datosObjetivo(distancia, alto, v);
      campo.resultado.textContent = `${t("hz_hidden")} ${altura(o.objHidden)} · ${t("hz_visible")} ${altura(alto - o.objHidden)}`;
      filas.push(
        [`${i + 1} · ${t("hz_drop")}`, largo(o.objDropFromObsSurf)],
        [`${i + 1} · ${t("hz_bulge")}`, largo(o.bulge)],
        [`${i + 1} · ${t("hz_lift")}`, largo(o.objLiftAbs)],
      );
    }

    tabla.replaceChildren(
      ...filas.flatMap(([nombre, valor]) => {
        const dt = nodo("dt");
        dt.textContent = nombre;
        const dd = nodo("dd");
        dd.textContent = valor;
        return [dt, dd];
      }),
    );

    const R = RADIO_TIERRA_M;
    lista.replaceChildren(
      ...[
        `k = 503 · P/T² · (0.0343 + dT/dh) = ${v.k.toFixed(3)}`,
        `R′ = R / (1 − k) = ${largo(R)} / (1 − ${v.k.toFixed(3)}) = ${largo(v.radio)}`,
        `${t("hz_dip")}: α = acos(R′ / (R′ + h)) = ${grados(v.dipRefractado)}`,
        `${t("hz_horizon_dist")}: s = R′ · α = ${largo(v.distancia)}`,
        `${t("hz_drop")}: R′ · (1 − cos(d / R′))`,
        `${t("hz_bulge")}: R′ · (1 − √(1 − sin²(d / 2R′)))`,
        `${t("hz_hidden")}: R′ · (1 − cos β) / cos β, β = d / R′ − α`,
      ].map((texto) => {
        const li = nodo("li");
        li.textContent = texto;
        return li;
      }),
    );
  };

  estado.on(pintar);
  textos.pintar(pintar);
}
