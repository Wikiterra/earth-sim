/**
 * hud.ts — la interfaz, con la disposición de Godot.
 *
 * Arriba: marca y pestañas de demo al centro; a la derecha, Carta, reproducción
 * y reloj. Abajo: la línea de tiempo y el pie por grupos con rúbrica (Capas,
 * Astros, Aplicación), como el pie de Godot. Todo lo que cambia sale del estado.
 */

import { partes, desdePartes, DIAS_UNIX_HASTA_CERO } from "../core/fechas";
import { FORMAS, type Forma } from "../core/geometria-mundo";
import type { Estado } from "../sim/estado";
import type { Reproductor } from "../sim/reproductor";
import { guardarIdioma, type Textos } from "./textos";
import { ponerTema } from "./tokens";

/** Iconos de los controles (glifos del sistema, sin fuentes extra). */
const ICONO = {
  sol: "☀",
  luna: "☾",
  rejilla: "▦",
  sombra: "◐",
  domo: "⌂",
  domoPersonal: "◍",
  estrellas: "★",
  disco: "◉",
  rectangulo: "▭",
  esfera: "●",
  capas: "▤",
} as const;

interface Capa {
  clave: keyof Estado;
  texto: string;
  grupo: "capas" | "astros";
}

const CAPAS: Capa[] = [
  { clave: "ShowFeGrid", texto: "grid", grupo: "capas" },
  { clave: "ShowShadow", texto: "shadow", grupo: "capas" },
  { clave: "ShowDomeGrid", texto: "dome", grupo: "capas" },
  { clave: "ShowSphere", texto: "pdome", grupo: "capas" },
  { clave: "ShowStars", texto: "stars", grupo: "capas" },
  { clave: "ShowSun", texto: "sun", grupo: "astros" },
  { clave: "ShowMoon", texto: "moon", grupo: "astros" },
];

/** Velocidades de reproducción, en días por segundo. */
const VELOCIDADES = [
  { texto: "speed_hour", dias: 1 / 24 },
  { texto: "speed_day", dias: 1 },
  { texto: "speed_year", dias: 365 },
] as const;

/** Grados con un decimal y hemisferio. */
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
  textos: Textos;
  textoDemo?: (clave: string) => string;
  alAbrirCarta?: () => void;
  alAbrirParametros?: () => void;
  alAbrirTutorial?: () => void;
}

export function crearHud(raiz: HTMLElement, estado: Estado, opciones: OpcionesHud): Hud {
  raiz.innerHTML = "";
  const { textos } = opciones;
  const t = (clave: string) => textos.t(`web.${clave}`);
  /** Texto y ayuda de un control, al día con el idioma. */
  const rotular = (b: HTMLElement, texto: string | null, ayuda?: string) =>
    textos.pintar(() => {
      if (texto) b.textContent = t(texto);
      if (ayuda) b.title = t(ayuda);
    });

  // --- barra superior: izquierda (hueco) · centro (marca + demos) · derecha ---
  const barra = document.createElement("header");
  barra.className = "barra";

  const izquierda = document.createElement("div");
  izquierda.className = "barra-lado";

  const centro = document.createElement("div");
  centro.className = "barra-centro";
  const marca = document.createElement("span");
  marca.className = "marca";
  marca.textContent = "Earth Sim";
  const separador = document.createElement("span");
  separador.className = "separador";
  centro.append(marca, separador);

  const demos = document.createElement("nav");
  demos.className = "demos";
  demos.setAttribute("aria-label", "Demos");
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
      demos.append(b);
    });
  }
  centro.append(demos);

  const botonTema = boton("◐", "");
  rotular(botonTema, null, "theme_tip");
  botonTema.className = "tema";
  const derecha = document.createElement("div");
  derecha.className = "barra-lado derecha";
  const botonCarta = boton("", "");
  rotular(botonCarta, "chart", "chart_tip");
  botonCarta.classList.add("carta");
  botonCarta.addEventListener("click", () => opciones.alAbrirCarta?.());
  const reproduccion = document.createElement("div");
  reproduccion.className = "grupo";
  const botonAtras = boton("", "");
  rotular(botonAtras, "back_day", "back_day_tip");
  const botonPlay = boton("", "");
  rotular(botonPlay, null, "play_tip");
  botonPlay.classList.add("principal");
  const botonAdelante = boton("", "");
  rotular(botonAdelante, "fwd_day", "fwd_day_tip");
  reproduccion.append(botonAtras, botonPlay, botonAdelante);

  const reloj = document.createElement("div");
  reloj.className = "reloj";
  const relojBoton = boton("", "");
  rotular(relojBoton, null, "clock_tip");
  relojBoton.className = "reloj-texto";
  const relojEntrada = document.createElement("input");
  relojEntrada.type = "datetime-local";
  relojEntrada.hidden = true;
  reloj.append(relojBoton, relojEntrada);
  derecha.append(botonCarta, reproduccion, reloj, botonTema);

  barra.append(izquierda, centro, derecha);

  // --- lectura centrada (sol, luna, observador) ---
  const lectura = document.createElement("div");
  lectura.className = "lectura";
  const lecturaSol = document.createElement("span");
  const lecturaLuna = document.createElement("span");
  const lecturaLugar = document.createElement("span");
  lectura.append(lecturaSol, lecturaLuna, lecturaLugar);

  // --- pie: línea de tiempo y grupos ---
  const pie = document.createElement("footer");
  pie.className = "pie";

  const lineaTiempo = document.createElement("div");
  lineaTiempo.className = "linea-tiempo";
  const etiquetaVelocidad = document.createElement("span");
  etiquetaVelocidad.className = "rotulo";
  rotular(etiquetaVelocidad, "speed");
  lineaTiempo.append(etiquetaVelocidad);
  const botonesVelocidad: HTMLButtonElement[] = [];
  let velocidad = 0;
  VELOCIDADES.forEach((v, i) => {
    const b = boton("", "");
    rotular(b, v.texto, "speed_tip");
    b.setAttribute("aria-pressed", String(i === velocidad));
    b.addEventListener("click", () => {
      velocidad = i;
      pintarVelocidad();
    });
    botonesVelocidad.push(b);
    lineaTiempo.append(b);
  });
  const botonHoy = boton("", "");
  rotular(botonHoy, "today", "today_tip");
  botonHoy.addEventListener("click", () => {
    estado.DateTime = Date.now() / 86_400_000 - DIAS_UNIX_HASTA_CERO;
    estado.update();
  });
  lineaTiempo.append(botonHoy);

  // Línea de tiempo del día: 0-24 h del día que se está viendo.
  const linea = document.createElement("input");
  linea.type = "range";
  linea.min = "0";
  linea.max = "1439";
  linea.step = "1";
  linea.className = "linea-dia";
  textos.pintar(() => linea.setAttribute("aria-label", t("hour_of_day")));
  const horaSalida = document.createElement("output");
  horaSalida.className = "hora-dia";
  linea.addEventListener("input", () => {
    const minutos = Number(linea.value);
    estado.DateTime = Math.floor(estado.DateTime) + minutos / 1440;
    estado.update();
  });
  lineaTiempo.append(linea, horaSalida);

  const grupos = document.createElement("div");
  grupos.className = "grupos";

  const botonesCapa = new Map<keyof Estado, HTMLButtonElement>();
  const cuerpoCapas = document.createElement("div");
  const cuerpoAstros = document.createElement("div");
  for (const capa of CAPAS) {
    const b = boton("", "");
    textos.pintar(() => {
      b.textContent = `${iconoCapa(capa.clave)} ${t(`layer_${capa.texto}`)}`;
      b.title = t(`layer_${capa.texto}_tip`);
    });
    b.setAttribute("aria-pressed", String(Boolean(estado[capa.clave])));
    b.addEventListener("click", () => {
      (estado[capa.clave] as unknown as boolean) = !(estado[capa.clave] as unknown as boolean);
      estado.update();
    });
    botonesCapa.set(capa.clave, b);
    (capa.grupo === "capas" ? cuerpoCapas : cuerpoAstros).append(b);
  }

  const cuerpoVista = document.createElement("div");
  const botonAlejar = boton("−", "");
  rotular(botonAlejar, null, "zoom_out");
  const botonAcercar = boton("+", "");
  rotular(botonAcercar, null, "zoom_in");
  const zoomValor = document.createElement("span");
  zoomValor.className = "valor-zoom";
  botonAlejar.addEventListener("click", () => {
    estado.Zoom /= 1.25;
    estado.update();
  });
  botonAcercar.addEventListener("click", () => {
    estado.Zoom *= 1.25;
    estado.update();
  });
  cuerpoVista.append(botonAlejar, zoomValor, botonAcercar);
  const zoomFlotante = document.createElement("div");
  zoomFlotante.className = "zoom-flotante";
  zoomFlotante.append(botonAlejar, zoomValor, botonAcercar);
  raiz.append(zoomFlotante);

  const cuerpoApp = document.createElement("div");
  const botonForma = boton("", "");
  rotular(botonForma, null, "shape_tip");
  botonForma.className = "forma";
  const botonPaseo = boton("", "");
  rotular(botonPaseo, null, "explore_tip");
  // En móvil el botón Carta vive en el pie: en la barra no cabe con el reloj.
  const botonCartaPie = boton("", "");
  rotular(botonCartaPie, "chart", "chart_tip");
  botonCartaPie.classList.add("solo-movil");
  botonCartaPie.addEventListener("click", () => opciones.alAbrirCarta?.());
  const botonParametros = boton("", "");
  rotular(botonParametros, "params", "params_tip");
  // El botón se escribe en el idioma al que cambia.
  const botonIdioma = boton("", "");
  rotular(botonIdioma, "lang", "lang_tip");
  botonIdioma.addEventListener("click", () => {
    const nuevo = textos.idioma === "es" ? "en" : "es";
    guardarIdioma(nuevo);
    textos.cambiar(nuevo);
  });
  botonParametros.addEventListener("click", () => opciones.alAbrirParametros?.());
  const botonTutorial = boton("", "");
  rotular(botonTutorial, "tutorial", "tutorial_tip");
  botonTutorial.addEventListener("click", () => opciones.alAbrirTutorial?.());
  cuerpoApp.append(botonForma, botonPaseo, botonCartaPie, botonParametros, botonTutorial, botonIdioma, botonTema);

  grupos.append(
    grupo(cuerpoCapas, (h) => rotular(h, "group_layers")),
    grupo(cuerpoAstros, (h) => rotular(h, "group_bodies")),
    grupo(cuerpoApp, (h) => rotular(h, "group_app")),
  );

  const descripcion = document.createElement("p");
  descripcion.className = "descripcion";
  descripcion.hidden = true;

  pie.append(lineaTiempo, descripcion, grupos);
  raiz.append(barra, lectura, pie);

  // --- acciones ---
  botonAtras.addEventListener("click", () => estado.avanzar(-1));
  botonAdelante.addEventListener("click", () => estado.avanzar(1));
  botonPlay.addEventListener("click", () => alternarReproduccion());
  botonForma.addEventListener("click", () => estado.ciclarForma(FORMAS));
  botonTema.addEventListener("click", () => {
    const claro = document.documentElement.style.colorScheme === "light";
    ponerTema(claro ? "oscuro" : "claro");
  });
  botonPaseo.addEventListener("click", () => {
    estado.WalkMode = !estado.WalkMode;
    estado.update();
  });
  relojBoton.addEventListener("click", () => {
    relojEntrada.hidden = false;
    relojBoton.hidden = true;
    relojEntrada.focus();
    relojEntrada.showPicker?.();
  });
  const cerrarReloj = () => {
    relojEntrada.hidden = true;
    relojBoton.hidden = false;
  };
  relojEntrada.addEventListener("blur", cerrarReloj);
  relojEntrada.addEventListener("change", () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(relojEntrada.value);
    if (m) {
      estado.DateTime = desdePartes(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]));
      estado.update();
    }
    cerrarReloj();
  });

  let temporizador: number | null = null;
  let ultimoTick = 0;
  const alternarReproduccion = () => {
    if (temporizador === null) {
      ultimoTick = performance.now();
      temporizador = window.setInterval(() => {
        const ahora = performance.now();
        const dt = Math.min((ahora - ultimoTick) / 1000, 0.5);
        ultimoTick = ahora;
        estado.avanzar((VELOCIDADES[velocidad]?.dias ?? 1 / 24) * dt);
      }, 100);
    } else {
      window.clearInterval(temporizador);
      temporizador = null;
    }
    pintarPlay();
  };

  const pintarPlay = () => {
    const jugando = temporizador !== null;
    botonPlay.textContent = t(jugando ? "pause" : "play");
    botonPlay.setAttribute("aria-pressed", String(jugando));
    for (const b of botonesDemo) b.classList.toggle("atenuada", jugando);
  };

  const pintarVelocidad = () => {
    botonesVelocidad.forEach((b, i) => b.setAttribute("aria-pressed", String(i === velocidad)));
  };

  const alTeclear = (ev: KeyboardEvent) => {
    if (ev.target instanceof HTMLInputElement) return;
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
    const iluminada = iluminacion(
      d.MoonCelestCoord as unknown as [number, number, number],
      d.SunCelestCoord as unknown as [number, number, number],
    );

    const texto = textoFecha(estado.DateTime);
    relojBoton.textContent = texto;
    const p = partes(estado.DateTime);
    const dd = (n: number) => String(n).padStart(2, "0");
    const valor = `${p.year}-${dd(p.month)}-${dd(p.day)}T${dd(p.hour)}:${dd(p.minute)}`;
    if (relojEntrada.value !== valor) relojEntrada.value = valor;

    // La línea del día sigue a la fecha (también cuando la mueve un demo).
    const minutos = p.hour * 60 + p.minute;
    if (document.activeElement !== linea) linea.value = String(minutos);
    horaSalida.textContent = `${dd(p.hour)}:${dd(p.minute)}`;

    botonForma.textContent = `${iconoForma(estado.WorldShape)} ${t(`shape_${estado.WorldShape}`)}`;
    zoomValor.textContent = `${estado.Zoom.toFixed(1)}×`;
    pintarPlay();
    pintarVelocidad();

    lecturaSol.innerHTML = `<b>${t("layer_sun")}</b> ${sol.azimuth.toFixed(0)}° az · ${sol.elevation.toFixed(0)}° alt`;
    lecturaLuna.innerHTML =
      `<b>${t("layer_moon")}</b> ${luna.elevation < 0 ? t("below_horizon") : `${luna.azimuth.toFixed(0)}° az · ${luna.elevation.toFixed(0)}° alt`}` +
      ` · ${(iluminada * 100).toFixed(0)} % ${t("lit")}`;
    lecturaLugar.textContent = estado.WalkMode
      ? t(window.matchMedia("(pointer: coarse)").matches ? "walk_hint_touch" : "walk_hint")
      : `${t("observer")} ${grados(estado.ObserverLat, "N", "S")}, ${grados(estado.ObserverLong, "E", t("west"))} · zoom ${estado.Zoom.toFixed(1)}×`;

    botonPaseo.textContent = t(estado.WalkMode ? "leave" : "explore");
    botonPaseo.setAttribute("aria-pressed", String(estado.WalkMode));

    const reproductor = opciones.reproductor;
    for (let i = 0; i < botonesDemo.length; i += 1) {
      botonesDemo[i]?.setAttribute("aria-pressed", String(reproductor?.reproduciendo === true && reproductor.indice === i));
    }
    const textoDemo = String((estado as unknown as Record<string, unknown>).Description ?? "");
    const traducido = textoDemo ? (opciones.textoDemo?.(textoDemo) ?? textoDemo) : "";
    descripcion.textContent = traducido;
    descripcion.hidden = traducido === "";

    for (const [clave, b] of botonesCapa) b.setAttribute("aria-pressed", String(Boolean(estado[clave])));
  };

  estado.on(actualizar);
  textos.pintar(actualizar);

  return { actualizar };
}

/** Un grupo del pie: rúbrica en versalitas y una fila de controles. */
function grupo(contenido: HTMLElement, titular: (rotulo: HTMLElement) => void): HTMLElement {
  const seccion = document.createElement("section");
  seccion.className = "grupo-pie";
  const rotulo = document.createElement("h3");
  rotulo.className = "rotulo";
  titular(rotulo);
  seccion.append(rotulo, contenido);
  return seccion;
}

function iconoCapa(clave: keyof Estado): string {
  switch (clave) {
    case "ShowFeGrid":
      return ICONO.rejilla;
    case "ShowShadow":
      return ICONO.sombra;
    case "ShowDomeGrid":
      return ICONO.domo;
    case "ShowSphere":
      return ICONO.domoPersonal;
    case "ShowStars":
      return ICONO.estrellas;
    case "ShowSun":
      return ICONO.sol;
    default:
      return ICONO.luna;
  }
}

function iconoForma(forma: Forma): string {
  return forma === "rect" ? ICONO.rectangulo : forma === "sphere" ? ICONO.esfera : ICONO.disco;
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

