/**
 * parametros.ts — panel de parámetros y estado.
 *
 * Los cuatro números que en Godot estaban en «Parámetros» (tamaño y altura del
 * domo, radio del domo personal y atmósfera), los rayos de la Tierra y el
 * estado: copiar y pegar el mismo JSON que «Copiar estado» de Godot.
 */

import type { Estado } from "../sim/estado";
import type { Textos } from "./textos";

export interface PanelParametros {
  alternar(): void;
  abrir(): void;
  cerrar(): void;
}

interface Control {
  clave: "DomeSize" | "DomeHeight" | "RadiusSphere" | "Pressure" | "Temperature";
  texto: string;
  min: number;
  max: number;
  paso: number;
  sufijo: string;
}

const CONTROLES: Control[] = [
  { clave: "DomeSize", texto: "p_dome_size", min: 1, max: 5, paso: 0.1, sufijo: "×" },
  { clave: "DomeHeight", texto: "p_dome_height", min: 2000, max: 20015, paso: 100, sufijo: " km" },
  { clave: "RadiusSphere", texto: "layer_pdome", min: 2000, max: 5000, paso: 100, sufijo: " km" },
  { clave: "Pressure", texto: "p_pressure", min: 500, max: 1100, paso: 1, sufijo: " mbar" },
  { clave: "Temperature", texto: "p_temperature", min: 250, max: 310, paso: 0.5, sufijo: " K" },
];

export function crearPanelParametros(raiz: HTMLElement, estado: Estado, textos: Textos): PanelParametros {
  const t = (clave: string) => textos.t(`web.${clave}`);
  const rotular = (e: HTMLElement, clave: string) => textos.pintar(() => (e.textContent = t(clave)));
  const panel = document.createElement("section");
  panel.className = "panel-parametros";
  panel.hidden = true;
  textos.pintar(() => panel.setAttribute("aria-label", t("params")));

  const cabeza = document.createElement("div");
  cabeza.className = "panel-cabeza";
  const encabezado = document.createElement("h2");
  rotular(encabezado, "params");
  cabeza.append(encabezado);
  const cerrar = document.createElement("button");
  cerrar.type = "button";
  rotular(cerrar, "close");
  cerrar.addEventListener("click", () => (panel.hidden = true));
  cabeza.append(cerrar);

  const cuerpo = document.createElement("div");
  cuerpo.className = "cuerpo-parametros";

  const valores = new Map<Control["clave"], HTMLOutputElement>();
  for (const control of CONTROLES) {
    const fila = document.createElement("label");
    fila.className = "fila-parametro";
    const titulo = document.createElement("span");
    rotular(titulo, control.texto);
    const salida = document.createElement("output");
    const rango = document.createElement("input");
    rango.type = "range";
    rango.min = String(control.min);
    rango.max = String(control.max);
    rango.step = String(control.paso);
    rango.value = String(estado[control.clave]);
    rango.addEventListener("input", () => {
      (estado[control.clave] as unknown as number) = Number(rango.value);
      estado.update();
    });
    valores.set(control.clave, salida);
    fila.append(titulo, salida, rango);
    cuerpo.append(fila);
  }

  // Rayos de la Tierra (capa que en Godot se activa con RayTarget/RaySource).
  const rayosTitulo = document.createElement("h3");
  rayosTitulo.className = "rotulo";
  rotular(rayosTitulo, "p_rays");
  cuerpo.append(rayosTitulo);

  const filaTarget = document.createElement("label");
  filaTarget.className = "fila-parametro fila-check";
  const targetTexto = document.createElement("span");
  rotular(targetTexto, "p_ray_target");
  const targetCheck = document.createElement("input");
  targetCheck.type = "checkbox";
  targetCheck.checked = estado.RayTarget >= 0.5;
  targetCheck.addEventListener("change", () => {
    estado.RayTarget = targetCheck.checked ? 1 : 0;
    estado.update();
  });
  filaTarget.append(targetTexto, targetCheck);

  const filaFuente = document.createElement("label");
  filaFuente.className = "fila-parametro";
  const fuenteTexto = document.createElement("span");
  rotular(fuenteTexto, "p_ray_source");
  const fuenteSelect = document.createElement("select");
  for (const [valor, clave] of [
    ["0", "p_ray_sun"],
    ["1", "p_ray_moon"],
    ["2", "p_ray_star"],
  ] as const) {
    const opcion = document.createElement("option");
    opcion.value = valor;
    rotular(opcion, clave);
    fuenteSelect.append(opcion);
  }
  fuenteSelect.value = String(Math.round(estado.RaySource));
  fuenteSelect.addEventListener("change", () => {
    estado.RaySource = Number(fuenteSelect.value);
    estado.update();
  });
  filaFuente.append(fuenteTexto, fuenteSelect);

  const filaMuchos = document.createElement("label");
  filaMuchos.className = "fila-parametro fila-check";
  const muchosTexto = document.createElement("span");
  rotular(muchosTexto, "p_many_rays");
  const muchosCheck = document.createElement("input");
  muchosCheck.type = "checkbox";
  muchosCheck.checked = estado.ShowManyRays;
  muchosCheck.addEventListener("change", () => {
    estado.ShowManyRays = muchosCheck.checked;
    estado.update();
  });
  filaMuchos.append(muchosTexto, muchosCheck);

  const filaCurv = document.createElement("label");
  filaCurv.className = "fila-parametro";
  const curvTexto = document.createElement("span");
  rotular(curvTexto, "p_ray_curv");
  const curvSalida = document.createElement("output");
  const curvRango = document.createElement("input");
  curvRango.type = "range";
  curvRango.min = "0.5";
  curvRango.max = "2";
  curvRango.step = "0.05";
  curvRango.value = String(estado.RayParameter);
  curvRango.addEventListener("input", () => {
    estado.RayParameter = Number(curvRango.value);
    estado.update();
  });
  filaCurv.append(curvTexto, curvSalida, curvRango);

  const pintarRayos = () => {
    targetCheck.checked = estado.RayTarget >= 0.5;
    fuenteSelect.value = String(Math.round(estado.RaySource));
    muchosCheck.checked = estado.ShowManyRays;
    curvRango.value = String(estado.RayParameter);
    curvSalida.textContent = `${estado.RayParameter.toFixed(2)}×`;
  };
  cuerpo.append(filaTarget, filaFuente, filaMuchos, filaCurv);

  // Estado: el mismo JSON que «Copiar estado» de Godot.
  const estadoCaja = document.createElement("div");
  estadoCaja.className = "estado-acciones";
  const copiar = document.createElement("button");
  copiar.type = "button";
  rotular(copiar, "copy_state");
  copiar.addEventListener("click", async () => {
    const texto = JSON.stringify(estado.toJSON());
    try {
      await navigator.clipboard.writeText(texto);
      aviso.textContent = t("copied");
    } catch {
      area.value = texto;
      area.hidden = false;
      area.select();
      aviso.textContent = t("copy_manual");
    }
  });
  const pegar = document.createElement("button");
  pegar.type = "button";
  rotular(pegar, "paste_state");
  pegar.addEventListener("click", async () => {
    try {
      const texto = await navigator.clipboard.readText();
      aplicarTexto(texto);
    } catch {
      area.hidden = false;
      area.focus();
      aviso.textContent = t("paste_manual");
    }
  });
  const restablecer = document.createElement("button");
  restablecer.type = "button";
  rotular(restablecer, "reset");
  restablecer.addEventListener("click", () => {
    estado.aplicar({
      ObserverLat: 0,
      ObserverLong: 15,
      Zoom: 1.4,
      CameraDirection: 30,
      CameraHeight: 25,
      CameraDistance: 200150,
      DateTime: 360.5,
      DomeSize: 1,
      DomeHeight: 9000,
      RadiusSphere: 5000,
      WorldShape: "disc",
    } as never);
    aviso.textContent = t("reset_done");
  });
  estadoCaja.append(copiar, pegar, restablecer);

  const area = document.createElement("textarea");
  area.hidden = true;
  area.placeholder = '{"DateTime":360.5,…}';
  area.rows = 3;
  const aplicar = document.createElement("button");
  aplicar.type = "button";
  rotular(aplicar, "apply_json");
  aplicar.addEventListener("click", () => aplicarTexto(area.value));

  const aviso = document.createElement("p");
  aviso.className = "aviso-parametros";

  const aplicarTexto = (texto: string) => {
    try {
      const datos = JSON.parse(texto) as Record<string, unknown>;
      estado.aplicar(datos as never);
      aviso.textContent = t("applied");
      area.hidden = true;
    } catch {
      aviso.textContent = t("invalid");
    }
  };

  cuerpo.append(estadoCaja, area, aplicar, aviso);
  panel.append(cabeza, cuerpo);
  raiz.append(panel);

  const pintar = () => {
    for (const control of CONTROLES) {
      const salida = valores.get(control.clave);
      if (salida) salida.textContent = `${Number(estado[control.clave]).toFixed(control.paso < 1 ? 1 : 0)}${control.sufijo}`;
    }
    pintarRayos();
  };
  estado.on(pintar);
  textos.pintar(() => {
    aviso.textContent = "";
    pintar();
  });

  return {
    alternar: () => {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) pintar();
    },
    abrir: () => {
      panel.hidden = false;
      pintar();
    },
    cerrar: () => (panel.hidden = true),
  };
}
