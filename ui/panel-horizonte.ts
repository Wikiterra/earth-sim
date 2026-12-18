/**
 * panel-horizonte.ts — controles y datos del modo Horizonte.
 *
 * A la vista quedan el telescopio, la refracción y los objetivos; los datos y
 * las fórmulas van plegados. En pantallas estrechas el panel entero empieza
 * plegado para no tapar la escena.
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
import type { Estado } from "../sim/estado";
import { ACIMUT_OBJETIVO } from "../world/vista-horizonte";
import type { Textos } from "./textos";

const OBJETIVOS = [
  { distancia: "TargetDistance", alto: "TargetHeight" },
  { distancia: "Target2Distance", alto: "Target2Height" },
] as const;

const FUENTE = "https://walter.bislins.ch/bloge/index.asp?page=Advanced+Earth+Curvature+Calculator";

const grados = (rad: number) => `${((rad * 180) / Math.PI).toFixed(3)}°`;
const largo = (m: number) => (Math.abs(m) >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(2)} m`);

function nodo<K extends keyof HTMLElementTagNameMap>(tipo: K, clase = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tipo);
  if (clase) e.className = clase;
  return e;
}

export function crearPanelHorizonte(raiz: HTMLElement, estado: Estado, textos: Textos): void {
  const t = (clave: string) => textos.t(`web.${clave}`);
  const rotular = (e: HTMLElement, clave: string) => textos.pintar(() => (e.textContent = t(clave)));
  const estrecho = window.matchMedia("(max-width: 720px)");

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
  plegar(estrecho.matches);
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

    const entrada = (clave: string, max: number, paso: string) => {
      const etiqueta = nodo("label");
      const texto = nodo("span");
      rotular(texto, clave);
      const control = nodo("input");
      control.type = "number";
      control.min = "0";
      control.max = String(max);
      control.step = paso;
      etiqueta.append(texto, control);
      return { etiqueta, control };
    };
    const distancia = entrada("hz_distance", 500, "0.5");
    const alto = entrada("hz_height", 9000, "1");
    distancia.control.addEventListener("change", () => {
      estado[claves.distancia] = Number(distancia.control.value) * 1000;
      estado.update();
    });
    alto.control.addEventListener("change", () => {
      estado[claves.alto] = Number(alto.control.value);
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
      [t("hz_eye"), largo(v.altura)],
      ["k", v.k.toFixed(3)],
      ["R′", `${(v.radio / 1000).toFixed(0)} km`],
      [t("hz_dip"), `${grados(v.dipRefractado)} (${t("hz_geometric")} ${grados(v.dipGeometrico)})`],
      [t("hz_horizon_dist"), `${largo(v.distancia)} (${t("hz_geometric")} ${largo(v.distanciaGeometrica)})`],
      [t("hz_sight"), largo(v.visual)],
      [t("hz_horizon_drop"), largo(v.caida)],
    ];

    for (const [i, campo] of campos.entries()) {
      const distancia = estado[campo.claves.distancia];
      const alto = estado[campo.claves.alto];
      if (document.activeElement !== campo.distancia) campo.distancia.value = String(distancia / 1000);
      if (document.activeElement !== campo.alto) campo.alto.value = String(alto);
      if (distancia <= 0) {
        campo.resultado.textContent = t("hz_no_target");
        continue;
      }
      const o = datosObjetivo(distancia, alto, v);
      campo.resultado.textContent = `${t("hz_hidden")} ${largo(o.objHidden)} · ${t("hz_visible")} ${largo(alto - o.objHidden)}`;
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

    const R = RADIO_TIERRA_M / 1000;
    lista.replaceChildren(
      ...[
        `k = 503 · P/T² · (0.0343 + dT/dh) = ${v.k.toFixed(3)}`,
        `R′ = R / (1 − k) = ${R} / (1 − ${v.k.toFixed(3)}) = ${(v.radio / 1000).toFixed(0)} km`,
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
