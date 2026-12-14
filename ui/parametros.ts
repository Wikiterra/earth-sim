/**
 * parametros.ts — panel de parámetros y estado.
 *
 * Los cuatro números que en Godot estaban en «Parámetros» (tamaño y altura del
 * domo, radio del domo personal y atmósfera) más el estado: copiar y pegar el
 * mismo JSON que «Copiar estado» de Godot.
 */

import type { Estado } from "../sim/estado";

export interface PanelParametros {
  alternar(): void;
  abrir(): void;
  cerrar(): void;
}

interface Control {
  clave: "DomeSize" | "DomeHeight" | "RadiusSphere" | "Pressure" | "Temperature";
  etiqueta: string;
  min: number;
  max: number;
  paso: number;
  sufijo: string;
}

const CONTROLES: Control[] = [
  { clave: "DomeSize", etiqueta: "Tamaño del domo", min: 1, max: 5, paso: 0.1, sufijo: "×" },
  { clave: "DomeHeight", etiqueta: "Altura del domo", min: 2000, max: 20015, paso: 100, sufijo: " km" },
  { clave: "RadiusSphere", etiqueta: "Domo personal", min: 2000, max: 5000, paso: 100, sufijo: " km" },
  { clave: "Pressure", etiqueta: "Presión", min: 500, max: 1100, paso: 1, sufijo: " mbar" },
  { clave: "Temperature", etiqueta: "Temperatura", min: 250, max: 310, paso: 0.5, sufijo: " K" },
];

export function crearPanelParametros(raiz: HTMLElement, estado: Estado): PanelParametros {
  const panel = document.createElement("section");
  panel.className = "panel-parametros";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Parámetros");

  const cabeza = document.createElement("div");
  cabeza.className = "panel-cabeza";
  cabeza.innerHTML = "<h2>Parámetros</h2>";
  const cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.textContent = "Cerrar";
  cerrar.addEventListener("click", () => (panel.hidden = true));
  cabeza.append(cerrar);

  const cuerpo = document.createElement("div");
  cuerpo.className = "cuerpo-parametros";

  const valores = new Map<Control["clave"], HTMLOutputElement>();
  for (const control of CONTROLES) {
    const fila = document.createElement("label");
    fila.className = "fila-parametro";
    const titulo = document.createElement("span");
    titulo.textContent = control.etiqueta;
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

  // Estado: el mismo JSON que «Copiar estado» de Godot.
  const estadoCaja = document.createElement("div");
  estadoCaja.className = "estado-acciones";
  const copiar = document.createElement("button");
  copiar.type = "button";
  copiar.textContent = "Copiar estado";
  copiar.addEventListener("click", async () => {
    const texto = JSON.stringify(estado.toJSON());
    try {
      await navigator.clipboard.writeText(texto);
      aviso.textContent = "Estado copiado al portapapeles.";
    } catch {
      area.value = texto;
      area.hidden = false;
      area.select();
      aviso.textContent = "Sin portapapeles: selecciona y copia el texto.";
    }
  });
  const pegar = document.createElement("button");
  pegar.type = "button";
  pegar.textContent = "Pegar estado";
  pegar.addEventListener("click", async () => {
    try {
      const texto = await navigator.clipboard.readText();
      aplicarTexto(texto);
    } catch {
      area.hidden = false;
      area.focus();
      aviso.textContent = "Sin portapapeles: pega el JSON aquí y pulsa Aplicar.";
    }
  });
  const restablecer = document.createElement("button");
  restablecer.type = "button";
  restablecer.textContent = "Restablecer";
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
    aviso.textContent = "Estado por defecto.";
  });
  estadoCaja.append(copiar, pegar, restablecer);

  const area = document.createElement("textarea");
  area.hidden = true;
  area.placeholder = '{"DateTime":360.5,…}';
  area.rows = 3;
  const aplicar = document.createElement("button");
  aplicar.type = "button";
  aplicar.textContent = "Aplicar JSON";
  aplicar.addEventListener("click", () => aplicarTexto(area.value));

  const aviso = document.createElement("p");
  aviso.className = "aviso-parametros";

  const aplicarTexto = (texto: string) => {
    try {
      const datos = JSON.parse(texto) as Record<string, unknown>;
      estado.aplicar(datos as never);
      aviso.textContent = "Estado aplicado.";
      area.hidden = true;
    } catch {
      aviso.textContent = "Ese texto no es un estado válido.";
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
  };
  estado.on(pintar);
  pintar();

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
