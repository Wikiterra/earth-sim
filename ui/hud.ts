/**
 * hud.ts — la interfaz: fecha, reproducción, forma del mundo, capas y lectura
 * de sol y luna. DOM puro; todo lo que cambia sale del estado único.
 */

import { partes, desdePartes } from "../core/fechas";
import { FORMAS, type Forma } from "../core/geometria-mundo";
import type { Estado } from "../sim/estado";
import type { Reproductor } from "../sim/reproductor";
import type { Textos } from "./textos";
import { ponerTema } from "./tokens";

const NOMBRE_FORMA: Record<Forma, string> = { disc: "Disco", rect: "Rectángulo", sphere: "Esfera" };

const CAPAS: Array<{ clave: keyof Estado; etiqueta: string; titulo: string }> = [
  { clave: "ShowFeGrid", etiqueta: "Rejilla", titulo: "Rejilla de meridianos y paralelos" },
  { clave: "ShowShadow", etiqueta: "Sombra", titulo: "Día y noche sobre la superficie" },
  { clave: "ShowDomeGrid", etiqueta: "Domo", titulo: "Cúpula exterior" },
  { clave: "ShowSphere", etiqueta: "Domo personal", titulo: "Domo del observador" },
  { clave: "ShowStars", etiqueta: "Estrellas", titulo: "Estrellas fijas" },
  { clave: "ShowSun", etiqueta: "Sol", titulo: "Sol y su luz" },
  { clave: "ShowMoon", etiqueta: "Luna", titulo: "Luna y su fase" },
];

/** Grados con un decimal y signo de hemisferio. */
function grados(valor: number, positivo: string, negativo: string): string {
  const signo = valor < 0 ? negativo : positivo;
  return `${Math.abs(valor).toFixed(1)}°${signo}`;
}

/** Texto `AAAA-MM-DD HH:MM UTC` a partir de días de simulación. */
function textoFecha(dias: number): string {
  const p = partes(dias);
  const dd = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${dd(p.month)}-${dd(p.day)} ${dd(p.hour)}:${dd(p.minute)} UTC`;
}

export interface Hud {
  actualizar(): void;
}

export interface OpcionesHud {
  reproductor?: Reproductor;
  textos?: Textos;
  textoDemo?: (clave: string) => string;
  alAbrirCarta?: () => void;
}

export function crearHud(raiz: HTMLElement, estado: Estado, opciones: OpcionesHud = {}): Hud {
  raiz.innerHTML = "";

  const barra = document.createElement("header");
  barra.className = "barra";

  const marca = document.createElement("div");
  marca.className = "marca";
  marca.innerHTML = `<strong>Earth Sim</strong><span>Three.js</span>`;

  const reproduccion = document.createElement("div");
  reproduccion.className = "grupo";
  const botonAtras = boton("−1 día", "Un día antes");
  const botonPlay = boton("Reproducir", "Reproducir o pausar (espacio)");
  botonPlay.classList.add("principal");
  const botonAdelante = boton("+1 día", "Un día después");
  reproduccion.append(botonAtras, botonPlay, botonAdelante);

  const fecha = document.createElement("div");
  fecha.className = "fecha";
  const fechaBoton = boton("", "Cambiar fecha y hora (UTC)");
  fechaBoton.className = "fecha-texto";
  const fechaEntrada = document.createElement("input");
  fechaEntrada.type = "datetime-local";
  fechaEntrada.hidden = true;
  fecha.append(fechaBoton, fechaEntrada);

  const botonForma = boton("Disco", "Cambia entre disco, rectángulo y esfera");
  botonForma.className = "forma";

  const botonTema = boton("◐", "Cambiar entre tema claro y oscuro");
  botonTema.className = "tema";

  const botonPaseo = boton("Explorar", "Primera persona: andar por la superficie");
  botonPaseo.className = "paseo";

  const botonCarta = boton("Carta", "Carta natal: viaja al día del nacimiento");
  botonCarta.addEventListener("click", () => opciones.alAbrirCarta?.());

  barra.append(marca, reproduccion, fecha, botonForma, botonPaseo, botonCarta, botonTema);

  const lectura = document.createElement("div");
  lectura.className = "lectura";
  const lecturaSol = document.createElement("span");
  const lecturaLuna = document.createElement("span");
  const lecturaLugar = document.createElement("span");
  lectura.append(lecturaSol, lecturaLuna, lecturaLugar);

  const pie = document.createElement("footer");
  pie.className = "pie";

  // Demos: una fila de chips; la activa se apaga al volver a pulsarla.
  const filaDemos = document.createElement("div");
  filaDemos.className = "demos";
  const botonesDemo: HTMLButtonElement[] = [];
  if (opciones.reproductor) {
    const reproductor = opciones.reproductor;
    reproductor.nombres.forEach((nombre, indice) => {
      const b = boton(nombre, `Demo ${nombre}`);
      b.addEventListener("click", () => {
        if (reproductor.reproduciendo && reproductor.indice === indice) reproductor.stop();
        else reproductor.start(indice);
      });
      botonesDemo.push(b);
      filaDemos.append(b);
    });
  } else {
    filaDemos.hidden = true;
  }

  const descripcion = document.createElement("p");
  descripcion.className = "descripcion";
  descripcion.hidden = true;

  const capas = document.createElement("div");
  capas.className = "capas";
  const botonesCapa = new Map<keyof Estado, HTMLButtonElement>();
  for (const capa of CAPAS) {
    const b = boton(capa.etiqueta, capa.titulo);
    b.setAttribute("aria-pressed", String(Boolean(estado[capa.clave])));
    b.addEventListener("click", () => {
      (estado[capa.clave] as unknown as boolean) = !(estado[capa.clave] as unknown as boolean);
      estado.update();
    });
    botonesCapa.set(capa.clave, b);
    capas.append(b);
  }
  pie.append(filaDemos, descripcion, capas);

  raiz.append(barra, lectura, pie);

  // --- acciones ---
  botonAtras.addEventListener("click", () => estado.avanzar(-1));
  botonAdelante.addEventListener("click", () => estado.avanzar(1));
  botonPlay.addEventListener("click", () => alternarReproduccion());
  botonForma.addEventListener("click", () => {
    estado.ciclarForma(FORMAS);
  });
  botonTema.addEventListener("click", () => {
    const claro = document.documentElement.style.colorScheme === "light";
    ponerTema(claro ? "oscuro" : "claro");
  });
  botonPaseo.addEventListener("click", () => {
    estado.WalkMode = !estado.WalkMode;
    estado.update();
  });
  fechaBoton.addEventListener("click", () => {
    fechaEntrada.hidden = false;
    fechaBoton.hidden = true;
    fechaEntrada.focus();
    fechaEntrada.showPicker?.();
  });
  const cerrarFecha = () => {
    fechaEntrada.hidden = true;
    fechaBoton.hidden = false;
  };
  fechaEntrada.addEventListener("blur", cerrarFecha);
  fechaEntrada.addEventListener("change", () => {
    const valor = fechaEntrada.value; // AAAA-MM-DDTHH:MM
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(valor);
    if (m) {
      estado.DateTime = desdePartes(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
      estado.update();
    }
    cerrarFecha();
  });

  let temporizador: number | null = null;
  const alternarReproduccion = () => {
    if (temporizador === null) {
      // Una hora por paso: se ve moverse el terminador sin saltarse el día.
      temporizador = window.setInterval(() => estado.avanzar(1 / 24), 120);
    } else {
      window.clearInterval(temporizador);
      temporizador = null;
    }
    pintarBotonPlay();
  };

  const pintarBotonPlay = () => {
    const jugando = temporizador !== null;
    botonPlay.textContent = jugando ? "Pausar" : "Reproducir";
    botonPlay.setAttribute("aria-pressed", String(jugando));
  };

  const alTeclear = (ev: KeyboardEvent) => {
    const enCampo = ev.target instanceof HTMLInputElement;
    if (enCampo) return;
    if (ev.code === "Space") {
      ev.preventDefault();
      alternarReproduccion();
    } else if (ev.code === "ArrowRight") {
      estado.avanzar(ev.shiftKey ? 1 / 24 : 1);
    } else if (ev.code === "ArrowLeft") {
      estado.avanzar(ev.shiftKey ? -1 / 24 : -1);
    }
  };
  window.addEventListener("keydown", alTeclear);

  const actualizar = () => {
    const d = estado.derived;
    const sol = d.SunAnglesGlobe as { azimuth: number; elevation: number };
    const luna = d.MoonAnglesGlobe as { azimuth: number; elevation: number };
    const fase = d.MoonCelestCoord as unknown as [number, number, number];
    const solCoord = d.SunCelestCoord as unknown as [number, number, number];
    const iluminada = iluminacion(fase, solCoord);

    fechaBoton.textContent = textoFecha(estado.DateTime);
    const p = partes(estado.DateTime);
    const dd = (n: number) => String(n).padStart(2, "0");
    const valor = `${p.year}-${dd(p.month)}-${dd(p.day)}T${dd(p.hour)}:${dd(p.minute)}`;
    if (fechaEntrada.value !== valor) fechaEntrada.value = valor;

    botonForma.textContent = NOMBRE_FORMA[estado.WorldShape];
    pintarBotonPlay();

    lecturaSol.innerHTML = `<b>Sol</b> ${sol.azimuth.toFixed(0)}° az · ${sol.elevation.toFixed(0)}° alt`;
    lecturaLuna.innerHTML =
      `<b>Luna</b> ${luna.elevation < 0 ? "bajo el horizonte" : `${luna.azimuth.toFixed(0)}° az · ${luna.elevation.toFixed(0)}° alt`}` +
      ` · ${(iluminada * 100).toFixed(0)} % iluminada`;
    lecturaLugar.textContent = estado.WalkMode
      ? "WASD andar · Q/E volar · arrastrar mirar · Mayús correr"
      : `Observador ${grados(estado.ObserverLat, "N", "S")}, ${grados(estado.ObserverLong, "E", "O")} · zoom ${estado.Zoom.toFixed(1)}×`;

    botonPaseo.textContent = estado.WalkMode ? "Salir" : "Explorar";
    botonPaseo.setAttribute("aria-pressed", String(estado.WalkMode));

    // Demo activa y su descripción (la clave `demo.xxxx` sale del CSV).
    const reproductor = opciones.reproductor;
    for (let i = 0; i < botonesDemo.length; i += 1) {
      botonesDemo[i]?.setAttribute("aria-pressed", String(reproductor?.reproduciendo === true && reproductor.indice === i));
    }
    const texto = String((estado as unknown as Record<string, unknown>).Description ?? "");
    const traducido = texto ? (opciones.textoDemo?.(texto) ?? texto) : "";
    descripcion.textContent = traducido;
    descripcion.hidden = traducido === "";

    for (const [clave, b] of botonesCapa) b.setAttribute("aria-pressed", String(Boolean(estado[clave])));
  };

  estado.on(actualizar);
  actualizar();

  return { actualizar };
}

function boton(texto: string, titulo: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = texto;
  b.title = titulo;
  return b;
}

/** Fracción iluminada de la luna a partir de las direcciones celestes. */
function iluminacion(luna: [number, number, number], sol: [number, number, number]): number {
  const norma = (v: [number, number, number]) => Math.hypot(v[0], v[1], v[2]) || 1;
  const producto = (luna[0] * sol[0] + luna[1] * sol[1] + luna[2] * sol[2]) / (norma(luna) * norma(sol));
  return Math.min(Math.max((1 - producto) / 2, 0), 1);
}
