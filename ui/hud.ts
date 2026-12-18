/**
 * hud.ts — la interfaz, con la disposición de Godot.
 *
 * Arriba: marca, pestañas de demo y reloj. Abajo: la barra de tiempo
 * (`tiempo.ts`) y un dock con las capas en un menú, la forma del mundo, los
 * modos y «Más» (`ajustes.ts`). Todo sale del estado.
 */

import { partes, desdePartes } from "../core/fechas";
import { FORMAS, type Forma } from "../core/geometria-mundo";
import { datosHorizonte } from "../core/physics";
import { WALK_FOV } from "../core/caminante";
import { FOCAL_MARCO_MM, FOCAL_PRISMATICOS_MM } from "../core/vista-horizonte";
import type { Estado } from "../sim/estado";
import type { Reproductor } from "../sim/reproductor";
import { textoDistancia } from "../core/unidades";
import { crearAjustes } from "./ajustes";
import { boton, rotular as rotularCon } from "./dom";
import type { Preferencias } from "./preferencias";
import { crearTiempo } from "./tiempo";
import type { Textos } from "./textos";

/** Iconos de los controles (glifos del sistema, sin fuentes extra). */
const ICONO = {
  sol: "☀",
  luna: "☾",
  rejilla: "▦",
  sombra: "◐",
  domo: "⌂",
  domoPersonal: "◍",
  estrellas: "★",
  orbitas: "◎",
  disco: "◉",
  rectangulo: "▭",
  esfera: "●",
  capas: "▤",
} as const;

interface Capa {
  claves: Array<keyof Estado>;
  etiqueta: string;
  ayuda: string;
  icono: string;
  grupo: "capas" | "astros" | "carta";
}

const CAPAS: Capa[] = [
  { claves: ["ShowFeGrid"], etiqueta: "layer_grid", ayuda: "layer_grid_tip", icono: ICONO.rejilla, grupo: "capas" },
  { claves: ["ShowShadow"], etiqueta: "layer_shadow", ayuda: "layer_shadow_tip", icono: ICONO.sombra, grupo: "capas" },
  { claves: ["ShowDomeGrid"], etiqueta: "layer_dome", ayuda: "layer_dome_tip", icono: ICONO.domo, grupo: "capas" },
  { claves: ["ShowSphere"], etiqueta: "layer_pdome", ayuda: "layer_pdome_tip", icono: ICONO.domoPersonal, grupo: "capas" },
  { claves: ["ShowStars"], etiqueta: "layer_stars", ayuda: "layer_stars_tip", icono: ICONO.estrellas, grupo: "capas" },
  { claves: ["ShowSun"], etiqueta: "layer_sun", ayuda: "layer_sun_tip", icono: ICONO.sol, grupo: "astros" },
  { claves: ["ShowMoon"], etiqueta: "layer_moon", ayuda: "layer_moon_tip", icono: ICONO.luna, grupo: "astros" },
  {
    claves: ["ShowSunTrack", "ShowMoonTrack"],
    etiqueta: "layer_orbits",
    ayuda: "layer_orbits_tip",
    icono: ICONO.orbitas,
    grupo: "astros",
  },
  {
    claves: ["ShowPlanets"],
    etiqueta: "chart_layer_planets",
    ayuda: "chart_layer_planets_tip",
    icono: ICONO.sol,
    grupo: "carta",
  },
  {
    claves: ["ShowZodiac"],
    etiqueta: "chart_layer_zodiac",
    ayuda: "chart_layer_zodiac_tip",
    icono: ICONO.orbitas,
    grupo: "carta",
  },
  {
    claves: ["ShowCatalogStars"],
    etiqueta: "chart_layer_catalog",
    ayuda: "chart_layer_catalog_tip",
    icono: ICONO.estrellas,
    grupo: "carta",
  },
];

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
  barra: HTMLElement;
  pie: HTMLElement;
}

export interface OpcionesHud {
  reproductor?: Reproductor;
  textos: Textos;
  preferencias: Preferencias;
  /** Nombre de la carta abierta, para enseñarla en la lectura. */
  nombreCarta?: () => string;
  textoDemo?: (clave: string) => string;
  alAbrirCarta?: () => void;
  alAbrirParametros?: () => void;
  alAbrirTutorial?: () => void;
  /** Zoom con los botones +/−: telescopio a pie u orbital según el modo. */
  alZoom?: (factor: number) => void;
}

export function crearHud(raiz: HTMLElement, estado: Estado, opciones: OpcionesHud): Hud {
  raiz.innerHTML = "";
  const { textos } = opciones;
  const t = (clave: string) => textos.t(`web.${clave}`);
  const rotular: Rotular = (b, texto, ayuda) => rotularCon(textos, b, texto, ayuda);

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

  const derecha = document.createElement("div");
  derecha.className = "barra-lado derecha";
  const reloj = document.createElement("div");
  reloj.className = "reloj";
  const relojBoton = boton("", "");
  rotular(relojBoton, null, "clock_tip");
  relojBoton.className = "reloj-texto";
  const relojEntrada = document.createElement("input");
  relojEntrada.type = "datetime-local";
  relojEntrada.hidden = true;
  reloj.append(relojBoton, relojEntrada);
  derecha.append(reloj);

  barra.append(izquierda, centro, derecha);

  // --- lectura centrada (sol, luna, observador) ---
  const lectura = document.createElement("div");
  lectura.className = "lectura";
  const lecturaSol = document.createElement("span");
  const lecturaLuna = document.createElement("span");
  const lecturaLugar = document.createElement("span");
  const lecturaHorizonte = document.createElement("span");
  lecturaHorizonte.hidden = true;
  const lecturaCarta = boton();
  lecturaCarta.className = "chip-carta";
  lecturaCarta.hidden = true;
  rotular(lecturaCarta, null, "chart_tip");
  lecturaCarta.addEventListener("click", () => opciones.alAbrirCarta?.());
  lectura.append(lecturaSol, lecturaLuna, lecturaLugar, lecturaHorizonte, lecturaCarta);

  // --- pie: línea de tiempo y grupos ---
  const pie = document.createElement("footer");
  pie.className = "pie";

  const tiempo = crearTiempo(estado, textos, () => pintarDemos());

  // --- dock: capas · forma · modos · más ---
  const dock = document.createElement("nav");
  dock.className = "dock";
  textos.pintar(() => dock.setAttribute("aria-label", t("group_app")));

  const botonCapas = botonDock(ICONO.capas, "group_layers", "layers_tip", rotular);
  const menuCapas = crearMenu(botonCapas);
  const botonesCapa: HTMLButtonElement[] = [];
  const secciones = {
    capas: seccionMenu("group_layers", rotular),
    astros: seccionMenu("group_bodies", rotular),
    carta: seccionMenu("group_chart", rotular),
  };
  menuCapas.panel.append(secciones.capas, secciones.astros, secciones.carta);
  for (const capa of CAPAS) {
    const b = boton("", "");
    b.className = "interruptor";
    textos.pintar(() => {
      b.textContent = `${capa.icono} ${t(capa.etiqueta)}`;
      b.title = t(capa.ayuda);
    });
    b.addEventListener("click", () => {
      const todasActivas = capa.claves.every((clave) => Boolean(estado[clave]));
      for (const clave of capa.claves) (estado[clave] as unknown as boolean) = !todasActivas;
      estado.update();
    });
    botonesCapa.push(b);
    secciones[capa.grupo].append(b);
  }

  const formas = document.createElement("div");
  formas.className = "segmentado";
  formas.setAttribute("role", "group");
  textos.pintar(() => formas.setAttribute("aria-label", t("shape_tip")));
  const botonesForma = FORMAS.map((forma) => {
    const b = botonDock(iconoForma(forma), `shape_${forma}`, `shape_${forma}`, rotular);
    b.addEventListener("click", () => {
      estado.WorldShape = forma;
      estado.update();
    });
    formas.append(b);
    return b;
  });

  const botonAlejar = boton("−", "");
  rotular(botonAlejar, null, "zoom_out");
  const botonAcercar = boton("+", "");
  rotular(botonAcercar, null, "zoom_in");
  const zoomValor = document.createElement("span");
  zoomValor.className = "valor-zoom";
  const cambiarZoom = (factor: number) => {
    if (opciones.alZoom) opciones.alZoom(factor);
    else {
      estado.Zoom *= factor;
      estado.update();
    }
  };
  botonAlejar.addEventListener("click", () => cambiarZoom(1 / 1.25));
  botonAcercar.addEventListener("click", () => cambiarZoom(1.25));
  const zoomFlotante = document.createElement("div");
  zoomFlotante.className = "zoom-flotante";
  zoomFlotante.append(botonAlejar, zoomValor, botonAcercar);

  const botonPaseo = botonDock("⌖", "explore", "explore_tip", rotular);
  const botonHorizonte = botonDock("∞", "horizon_mode", "horizon_mode_tip", rotular);
  botonHorizonte.addEventListener("click", () => {
    if (estado.HorizonMode && estado.FocalMm >= FOCAL_MARCO_MM) {
      estado.HorizonMode = false;
      estado.WalkFov = WALK_FOV;
      estado.WalkPitch = 0;
    } else {
      // Se mira donde ya miraba el personaje, a la altura del horizonte.
      estado.HorizonMode = true;
      estado.FocalMm = FOCAL_PRISMATICOS_MM;
      estado.WalkPitch = -datosHorizonte(estado.Pressure, estado.Temperature, estado.WalkAltitude).refracted;
    }
    estado.update();
  });
  const botonCarta = botonDock("✶", "chart", "chart_tip", rotular);
  botonCarta.addEventListener("click", () => opciones.alAbrirCarta?.());

  const botonMas = botonDock("⋯", "more", "more_tip", rotular);
  const menuMas = crearMenu(botonMas);
  menuMas.panel.classList.add("ajustes");
  crearAjustes(menuMas.panel, {
    textos,
    preferencias: opciones.preferencias,
    alAbrirParametros: () => opciones.alAbrirParametros?.(),
    alAbrirTutorial: () => opciones.alAbrirTutorial?.(),
    cerrar: menuMas.cerrar,
  });

  dock.append(menuCapas.caja, formas, botonPaseo, botonHorizonte, botonCarta, menuMas.caja);

  const descripcion = document.createElement("p");
  descripcion.className = "descripcion";
  descripcion.hidden = true;

  // El zoom va colgado del pie: así nunca lo pisa, mida lo que mida.
  pie.append(zoomFlotante, tiempo.caja, descripcion, dock);
  raiz.append(barra, lectura, pie);

  // --- acciones ---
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

  const pintarDemos = () => {
    for (const b of botonesDemo) b.classList.toggle("atenuada", tiempo.jugando());
  };

  const alTeclear = (ev: KeyboardEvent) => {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
    if (ev.code === "Space" && !(ev.target instanceof HTMLButtonElement)) {
      ev.preventDefault();
      tiempo.alternar();
    } else if (estado.WalkMode) {
      // A pie las flechas andan: no mueven la fecha.
      return;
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

    tiempo.actualizar();

    FORMAS.forEach((forma, i) => botonesForma[i]?.setAttribute("aria-pressed", String(estado.WorldShape === forma)));
    zoomValor.textContent = estado.HorizonMode
      ? `${Math.round(estado.FocalMm)} mm`
      : `${(estado.WalkMode ? WALK_FOV / estado.WalkFov : estado.Zoom).toFixed(1)}×`;
    botonHorizonte.hidden = !estado.WalkMode;
    botonHorizonte.setAttribute("aria-pressed", String(estado.HorizonMode && estado.FocalMm >= FOCAL_MARCO_MM));
    pintarDemos();
    botonCarta.setAttribute("aria-pressed", String(estado.ChartMode));
    lecturaCarta.hidden = !estado.ChartMode;
    if (estado.ChartMode) lecturaCarta.textContent = `✶ ${opciones.nombreCarta?.() ?? t("chart")}`;

    lecturaSol.innerHTML = `<b>${t("layer_sun")}</b> ${sol.azimuth.toFixed(0)}° az · ${sol.elevation.toFixed(0)}° alt`;
    lecturaLuna.innerHTML =
      `<b>${t("layer_moon")}</b> ${luna.elevation < 0 ? t("below_horizon") : `${luna.azimuth.toFixed(0)}° az · ${luna.elevation.toFixed(0)}° alt`}` +
      ` · ${(iluminada * 100).toFixed(0)} % ${t("lit")}`;
    lecturaLugar.textContent = estado.WalkMode
      ? t(window.matchMedia("(pointer: coarse)").matches ? "walk_hint_touch" : "walk_hint")
      : `${t("observer")} ${grados(estado.ObserverLat, "N", "S")}, ${grados(estado.ObserverLong, t("east"), t("west"))} · zoom ${estado.Zoom.toFixed(1)}×`;
    // En primera persona las cifras son las del panel, con su refracción.
    lecturaHorizonte.hidden = !estado.WalkMode || estado.HorizonMode;
    if (estado.WalkMode) {
      const h = datosHorizonte(estado.Pressure, estado.Temperature, estado.WalkAltitude);
      lecturaHorizonte.textContent = t("horizon_line")
        .replace("%s", textoDistancia(h.distance, opciones.preferencias.unidades))
        .replace("%s", h.geometric.toFixed(3))
        .replace("%s", h.refracted.toFixed(3));
    }
    secciones.carta.hidden = !estado.ChartMode || estado.WalkMode;
    // A pie solo Sol y Luna cambian algo: el resto es de la escena orbital.
    secciones.capas.hidden = estado.WalkMode;

    // El texto de `explore` trae su icono en el CSV; aquí el icono va aparte.
    const texto2 = botonPaseo.querySelector(".txt");
    if (texto2) texto2.textContent = t(estado.WalkMode ? "leave" : "explore");
    botonPaseo.title = t("explore_tip");
    botonPaseo.setAttribute("aria-pressed", String(estado.WalkMode));

    const reproductor = opciones.reproductor;
    for (let i = 0; i < botonesDemo.length; i += 1) {
      botonesDemo[i]?.setAttribute("aria-pressed", String(reproductor?.reproduciendo === true && reproductor.indice === i));
    }
    const textoDemo = String((estado as unknown as Record<string, unknown>).Description ?? "");
    const traducido = textoDemo ? (opciones.textoDemo?.(textoDemo) ?? textoDemo) : "";
    descripcion.textContent = traducido;
    descripcion.hidden = traducido === "";

    CAPAS.forEach((capa, i) => {
      const b = botonesCapa[i];
      if (!b) return;
      b.setAttribute("aria-pressed", String(capa.claves.every((clave) => Boolean(estado[clave]))));
      b.hidden = estado.WalkMode && !(capa.claves[0] === "ShowSun" || capa.claves[0] === "ShowMoon");
    });
  };

  estado.on(actualizar);
  textos.pintar(actualizar);

  return { actualizar, barra, pie };
}

type Rotular = (b: HTMLElement, texto: string | null, ayuda?: string) => void;

/** Botón del dock: icono y texto aparte, para quedarse en icono en estrecho. */
function botonDock(icono: string, texto: string, ayuda: string, rotular: Rotular): HTMLButtonElement {
  const b = boton("", "");
  const ic = document.createElement("span");
  ic.className = "ic";
  ic.setAttribute("aria-hidden", "true");
  ic.textContent = icono;
  const txt = document.createElement("span");
  txt.className = "txt";
  rotular(txt, texto);
  rotular(b, null, ayuda);
  b.append(ic, txt);
  return b;
}

/** Menú emergente sobre su botón: se cierra con Esc o pulsando fuera. */
function crearMenu(disparador: HTMLButtonElement): { caja: HTMLElement; panel: HTMLElement; cerrar(): void } {
  const caja = document.createElement("div");
  caja.className = "menu";
  const panel = document.createElement("div");
  panel.className = "menu-panel";
  panel.hidden = true;
  const abrir = (abierto: boolean) => {
    panel.hidden = !abierto;
    disparador.setAttribute("aria-expanded", String(abierto));
  };
  abrir(false);
  disparador.addEventListener("click", (ev) => {
    abrir(panel.hidden === true);
    // Con teclado (clic sin ratón) el foco entra en el menú.
    if (!panel.hidden && ev.detail === 0) panel.querySelector("button")?.focus();
  });
  document.addEventListener("pointerdown", (ev) => {
    if (!caja.contains(ev.target as Node)) abrir(false);
  });
  caja.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || panel.hidden) return;
    ev.stopPropagation();
    abrir(false);
    disparador.focus();
  });
  caja.append(disparador, panel);
  return { caja, panel, cerrar: () => abrir(false) };
}

/** Bloque de un menú con su rúbrica. */
function seccionMenu(rotulo: string, rotular: Rotular): HTMLElement {
  const seccion = document.createElement("section");
  const titulo = document.createElement("h3");
  titulo.className = "rotulo";
  rotular(titulo, rotulo);
  seccion.append(titulo);
  return seccion;
}

function iconoForma(forma: Forma): string {
  return forma === "rect" ? ICONO.rectangulo : forma === "sphere" ? ICONO.esfera : ICONO.disco;
}

/** Fracción iluminada de la luna a partir de las direcciones celestes. */
function iluminacion(luna: [number, number, number], sol: [number, number, number]): number {
  const norma = (v: [number, number, number]) => Math.hypot(v[0], v[1], v[2]) || 1;
  const producto = (luna[0] * sol[0] + luna[1] * sol[1] + luna[2] * sol[2]) / (norma(luna) * norma(sol));
  return Math.min(Math.max((1 - producto) / 2, 0), 1);
}

