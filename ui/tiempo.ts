/**
 * tiempo.ts — la barra de tiempo: reproducir, vista (hora, día, semana, mes
 * lunar o año), velocidad, «Hoy» y el deslizador con sus particiones.
 */

import { DIAS_UNIX_HASTA_CERO, partes } from "../core/fechas";
import { desplazar, fechaEnPaso, VISTAS, ventana, type Rotulos, type Ventana, type Vista } from "../core/linea-tiempo";
import type { Estado } from "../sim/estado";
import { boton, nodo, rotular, segmentado } from "./dom";
import type { Textos } from "./textos";

/** Velocidades de reproducción, en días por segundo. */
const VELOCIDADES = [
  { texto: "speed_hour", dias: 1 / 24 },
  { texto: "speed_day", dias: 1 },
  { texto: "speed_year", dias: 365 },
] as const;

const CLAVE_VISTA = "earthsim:vista-tiempo";

const dos = (n: number) => String(n).padStart(2, "0");

function vistaGuardada(): Vista {
  try {
    const v = localStorage.getItem(CLAVE_VISTA) as Vista | null;
    return v !== null && VISTAS.includes(v) ? v : "dia";
  } catch {
    return "dia";
  }
}

export interface Tiempo {
  caja: HTMLElement;
  jugando(): boolean;
  alternar(): void;
  actualizar(): void;
}

export function crearTiempo(estado: Estado, textos: Textos, alCambiarReproduccion: () => void): Tiempo {
  const t = (clave: string) => textos.t(`web.${clave}`);
  const caja = nodo("div", "linea-tiempo");
  let vista = vistaGuardada();
  let actual: Ventana | null = null;
  let claveMarcas = "";

  const botonPlay = boton();
  botonPlay.className = "reproducir";
  rotular(textos, botonPlay, null, "play_tip");

  const vistas = segmentado(VISTAS, (v) => {
    vista = v;
    try {
      localStorage.setItem(CLAVE_VISTA, v);
    } catch {
      /* sin almacenamiento: solo dura la visita */
    }
    actualizar();
  });
  vistas.caja.classList.add("vistas");
  textos.pintar(() => vistas.caja.setAttribute("aria-label", t("view")));
  for (const v of VISTAS) rotular(textos, vistas.botones[v], `view_${v}`, `view_${v}_tip`);

  const velocidad = nodo("select", "velocidad");
  for (const [i, v] of VELOCIDADES.entries()) {
    const opcion = nodo("option");
    opcion.value = String(i);
    rotular(textos, opcion, v.texto);
    velocidad.append(opcion);
  }
  textos.pintar(() => {
    velocidad.title = t("speed_tip");
    velocidad.setAttribute("aria-label", t("speed"));
  });

  const botonHoy = boton();
  botonHoy.className = "hoy";
  rotular(textos, botonHoy, "today", "today_tip");
  botonHoy.addEventListener("click", () => {
    estado.DateTime = Date.now() / 86_400_000 - DIAS_UNIX_HASTA_CERO;
    estado.update();
  });

  const anterior = boton("‹");
  const siguiente = boton("›");
  anterior.className = siguiente.className = "paso";
  const mover = (sentido: 1 | -1) => {
    estado.DateTime = desplazar(vista, estado.DateTime, sentido);
    estado.update();
  };
  anterior.addEventListener("click", () => mover(-1));
  siguiente.addEventListener("click", () => mover(1));

  const pista = nodo("div", "pista-tiempo");
  const linea = nodo("input", "linea-dia");
  linea.type = "range";
  linea.min = "0";
  linea.step = "1";
  textos.pintar(() => linea.setAttribute("aria-label", t("timeline")));
  linea.addEventListener("input", () => {
    if (!actual) return;
    estado.DateTime = fechaEnPaso(actual, estado.DateTime, Number(linea.value));
    estado.update();
  });
  const regla = nodo("div", "regla");
  regla.setAttribute("aria-hidden", "true");
  pista.append(linea, regla);
  const salida = nodo("output", "hora-dia");

  const controles = nodo("div", "tiempo-controles");
  controles.append(botonPlay, vistas.caja, velocidad, botonHoy);
  const deslizador = nodo("div", "tiempo-deslizador");
  deslizador.append(anterior, pista, siguiente, salida);
  caja.append(controles, deslizador);

  /** Nombres de meses y días del idioma vigente, sin tablas propias. */
  const rotulos = (): Rotulos => {
    const mes = new Intl.DateTimeFormat(textos.idioma, { month: "short", timeZone: "UTC" });
    const dia = new Intl.DateTimeFormat(textos.idioma, { weekday: "short", timeZone: "UTC" });
    return {
      mes: (m) => mes.format(Date.UTC(2017, m - 1, 1)),
      // El 2.1.2017 fue lunes.
      diaSemana: (d) => dia.format(Date.UTC(2017, 0, 2 + d)),
    };
  };

  const pintarRegla = (v: Ventana) => {
    const clave = `${vista}|${v.inicio.toFixed(5)}|${textos.idioma}`;
    if (clave === claveMarcas) return;
    claveMarcas = clave;
    regla.replaceChildren(
      ...v.marcas.map((marca) => {
        const e = nodo("span", marca.mayor ? "marca-tiempo mayor" : "marca-tiempo");
        e.style.left = `${(marca.en / v.duracion) * 100}%`;
        // En las vistas de semana y año el rótulo va en medio del tramo, sin raya.
        if (!marca.mayor && marca.rotulo) e.classList.add("solo-rotulo");
        if (marca.rotulo) {
          const texto = nodo("span");
          texto.textContent = marca.rotulo;
          e.append(texto);
        }
        return e;
      }),
    );
  };

  const lectura = () => {
    const p = partes(estado.DateTime);
    const hora = `${dos(p.hour)}:${dos(p.minute)}`;
    if (vista === "hora" || vista === "dia") return hora;
    const fecha = new Intl.DateTimeFormat(textos.idioma, { day: "numeric", month: "short", timeZone: "UTC" });
    const dia = fecha.format(Date.UTC(p.year, p.month - 1, p.day));
    return vista === "anio" ? dia : `${dia} ${hora}`;
  };

  const actualizar = () => {
    vistas.marcar(vista);
    actual = ventana(vista, estado.DateTime, rotulos());
    const pasos = Math.round(actual.duracion / actual.paso);
    linea.max = String(pasos - 1);
    linea.value = String(Math.min(Math.floor((estado.DateTime - actual.inicio + 1 / 2880) / actual.paso), pasos - 1));
    salida.textContent = lectura();
    linea.setAttribute("aria-valuetext", salida.textContent);
    anterior.title = t(`prev_${vista}`);
    anterior.setAttribute("aria-label", anterior.title);
    siguiente.title = t(`next_${vista}`);
    siguiente.setAttribute("aria-label", siguiente.title);
    pintarRegla(actual);
  };

  let temporizador: number | null = null;
  let ultimoTick = 0;
  const pintarPlay = () => {
    const jugando = temporizador !== null;
    botonPlay.textContent = jugando ? "⏸" : "▶";
    botonPlay.setAttribute("aria-label", t(jugando ? "pause" : "play").replace(/^\S+\s/, ""));
    botonPlay.setAttribute("aria-pressed", String(jugando));
  };
  const alternar = () => {
    if (temporizador === null) {
      ultimoTick = performance.now();
      temporizador = window.setInterval(() => {
        const ahora = performance.now();
        const dt = Math.min((ahora - ultimoTick) / 1000, 0.5);
        ultimoTick = ahora;
        estado.avanzar((VELOCIDADES[Number(velocidad.value)]?.dias ?? 1 / 24) * dt);
      }, 100);
    } else {
      window.clearInterval(temporizador);
      temporizador = null;
    }
    pintarPlay();
    alCambiarReproduccion();
  };
  botonPlay.addEventListener("click", alternar);
  textos.pintar(pintarPlay);

  return { caja, jugando: () => temporizador !== null, alternar, actualizar };
}
