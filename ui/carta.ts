/**
 * carta.ts — panel de carta natal.
 *
 * Lista los preajustes de `data/historical.json`, deja crear perfiles propios
 * (guardados en localStorage) y, al abrir una carta, lleva la simulación a la
 * fecha y el lugar del nacimiento. La rueda es SVG: signos, cúspides, cuerpos y
 * aspectos, con la misma geometría que la ficha de Godot.
 */

import type { Carta } from "../core/natal";
import type { Cifrado } from "../core/gematria";
import { todosLosValores } from "../core/gematria";
import type { Estado } from "../sim/estado";
import { jdDePerfil, type Perfil, type Preajuste, type SesionCarta } from "../sim/carta";
import type { Textos } from "./textos";

const GLIFO: Record<string, string> = {
  sun: "☉",
  moon: "☽",
  mercury: "☿",
  venus: "♀",
  mars: "♂",
  jupiter: "♃",
  saturn: "♄",
  uranus: "♅",
  neptune: "♆",
  pluto: "♇",
  chiron: "⚷",
  node: "☊",
  asc: "AC",
  mc: "MC",
};

const SIGNO = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];
const SIGNO_CLAVE = ["aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces"];
const ASPECTO = { conj: "☌", opp: "☍", tri: "△", sq: "□", sext: "✶" } as const;
const ELEMENTOS = ["fire", "earth", "air", "water"] as const;
const MODALIDADES = ["cardinal", "fixed", "mutable"] as const;

const PERFILES = "earthsim:perfiles";

export interface OpcionesPanel {
  estado: Estado;
  sesion: SesionCarta;
  preajustes: Preajuste[];
  cifrados: Cifrado[];
  textos: Textos;
}

export interface PanelCarta {
  alternar(): void;
  abrir(): void;
  cerrar(): void;
  abierto(): boolean;
}

const leerPerfiles = (): Perfil[] => {
  try {
    return JSON.parse(localStorage.getItem(PERFILES) ?? "[]") as Perfil[];
  } catch {
    return [];
  }
};
const guardarPerfiles = (perfiles: Perfil[]) => {
  try {
    localStorage.setItem(PERFILES, JSON.stringify(perfiles));
  } catch {
    /* sin almacenamiento: la carta se calcula igual */
  }
};

const grados = (l: number) => `${l.toFixed(1)}°`;

export function crearPanelCarta(raiz: HTMLElement, opciones: OpcionesPanel): PanelCarta {
  const { estado, sesion, textos } = opciones;
  const panel = document.createElement("aside");
  panel.className = "panel-carta";
  panel.hidden = true;
  raiz.append(panel);
  const t = (clave: string) => textos.t(`web.${clave}`);

  let carta: Carta | null = null;

  const cerrar = () => {
    panel.hidden = true;
  };
  const abrir = () => {
    panel.hidden = false;
    if (carta) pintarCarta();
    else pintarLista();
  };

  const pintarLista = () => {
    panel.innerHTML = "";
    const cabeza = document.createElement("div");
    cabeza.className = "panel-cabeza";
    const titulo = document.createElement("h2");
    titulo.textContent = t("c_title");
    const cerrarBtn = document.createElement("button");
    cerrarBtn.type = "button";
    cerrarBtn.textContent = t("close");
    cerrarBtn.addEventListener("click", cerrar);
    cabeza.append(titulo, cerrarBtn);

    const buscador = document.createElement("input");
    buscador.type = "search";
    buscador.placeholder = t("c_search");
    buscador.setAttribute("aria-label", t("c_search_label"));

    const lista = document.createElement("ul");
    lista.className = "lista-cartas";
    const pintarFilas = () => {
      const filtro = buscador.value.toLowerCase();
      lista.innerHTML = "";
      for (const p of opciones.preajustes) {
        const nombre = textos.idioma === "en" ? p.name_en || p.name_es : p.name_es || p.name_en;
        if (filtro && !`${nombre} ${p.date_text} ${p.place}`.toLowerCase().includes(filtro)) continue;
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.innerHTML = `<strong>${nombre}</strong><span>${p.date_text} · ${p.place}</span><em title="${t("c_reliability")}">${p.reliability}</em>`;
        b.addEventListener("click", () => {
          carta = sesion.abrirPreajuste(p.id);
          pintarCarta();
        });
        li.append(b);
        lista.append(li);
      }
      if (lista.children.length === 0) {
        const vacio = document.createElement("li");
        vacio.className = "vacio";
        vacio.textContent = t("c_no_results");
        lista.append(vacio);
      }
    };
    buscador.addEventListener("input", pintarFilas);
    pintarFilas();

    // Perfiles propios.
    const perfilCabeza = document.createElement("h3");
    perfilCabeza.textContent = t("c_mine");
    const perfiles = document.createElement("div");
    perfiles.className = "perfiles";
    const guardados = leerPerfiles();
    if (guardados.length === 0) {
      const vacio = document.createElement("p");
      vacio.className = "vacio";
      vacio.textContent = t("c_no_profiles");
      perfiles.append(vacio);
    }
    for (const perfil of guardados) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = perfil.name;
      b.addEventListener("click", async () => {
        b.disabled = true;
        carta = await sesion.abrirPerfil(perfil);
        b.disabled = false;
        pintarCarta();
      });
      perfiles.append(b);
    }

    // Alta de perfil.
    const form = document.createElement("form");
    form.className = "form-carta";
    form.innerHTML = `
      <h3>${t("c_new")}</h3>
      <label>${t("c_name")} <input name="name" required maxlength="40" autocomplete="off" /></label>
      <div class="fila">
        <label>${t("c_date")} <input name="date" type="date" required /></label>
        <label>${t("c_time")} <input name="hour" type="time" value="12:00" /></label>
      </div>
      <div class="fila">
        <label>${t("c_offset")} <input name="tz" type="number" step="0.5" value="0" /></label>
        <label class="check"><input name="sinHora" type="checkbox" /> ${t("c_no_time")}</label>
      </div>
      <div class="fila">
        <label>${t("c_lat")} <input name="lat" type="number" step="0.0001" value="0" required /></label>
        <label>${t("c_lon")} <input name="lng" type="number" step="0.0001" value="0" required /></label>
      </div>
      <button type="submit" class="principal">${t("c_submit")}</button>
      <p class="estado-calculo" hidden>${t("c_loading")}</p>
    `;
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const datos = new FormData(form);
      const fecha = String(datos.get("date") ?? "");
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
      if (!m) return;
      const horaTexto = String(datos.get("hour") ?? "12:00");
      const [hh, mm] = horaTexto.split(":").map(Number);
      const perfil: Perfil = {
        id: `perfil-${Date.now()}`,
        name: String(datos.get("name") ?? t("c_unnamed")),
        year: Number(m[1]),
        month: Number(m[2]),
        day: Number(m[3]),
        hour: hh ?? 12,
        minute: mm ?? 0,
        utc_offset_h: Number(datos.get("tz") ?? 0),
        lat: Number(datos.get("lat") ?? 0),
        lon: Number(datos.get("lng") ?? 0),
        time_unknown: datos.get("sinHora") !== null,
      };
      const aviso = form.querySelector<HTMLParagraphElement>(".estado-calculo");
      if (aviso) aviso.hidden = false;
      void sesion.abrirPerfil(perfil).then((resultado) => {
        if (aviso) aviso.hidden = true;
        if (!resultado) return;
        carta = resultado;
        guardarPerfiles([...leerPerfiles().filter((p) => p.name !== perfil.name), perfil]);
        pintarCarta();
      });
    });

    panel.append(cabeza, buscador, lista, perfilCabeza, perfiles, form);
  };

  const pintarCarta = () => {
    if (!carta) {
      pintarLista();
      return;
    }
    panel.innerHTML = "";
    const cabeza = document.createElement("div");
    cabeza.className = "panel-cabeza";
    const titulo = document.createElement("h2");
    const perfil = leerPerfiles().find((p) => p.id === estado.ChartProfileId);
    const preajuste = opciones.preajustes.find((p) => p.id === estado.ChartProfileId);
    titulo.textContent =
      perfil?.name ??
      (preajuste ? (textos.idioma === "en" ? preajuste.name_en : preajuste.name_es) : t("chart"));
    const acciones = document.createElement("div");
    acciones.className = "acciones";
    const volver = document.createElement("button");
    volver.type = "button";
    volver.textContent = t("c_other");
    volver.addEventListener("click", () => {
      carta = null;
      pintarLista();
    });
    const salir = document.createElement("button");
    salir.type = "button";
    salir.className = "principal";
    salir.textContent = t("c_exit");
    salir.addEventListener("click", () => {
      sesion.salir();
      carta = null;
      cerrar();
    });
    acciones.append(volver, salir);
    cabeza.append(titulo, acciones);

    const cuerpo = document.createElement("div");
    cuerpo.className = "cuerpo-carta";
    cuerpo.innerHTML = rueda(carta, textos) + tablaCuerpos(carta, textos) + tablaAspectos(carta, textos) + balance(carta, textos);
    if (perfil?.name) cuerpo.append(gematria(perfil.name, opciones.cifrados, textos));
    // Arco del aspecto bajo el puntero en la rueda (capa 3D chart_aspect).
    for (const linea of cuerpo.querySelectorAll<SVGLineElement>(".aspecto")) {
      const a = linea.dataset.a ?? "";
      const b = linea.dataset.b ?? "";
      const kind = linea.dataset.kind ?? "";
      const activar = () => {
        estado.chartHover = { a, b, kind };
        estado.update();
      };
      const apagar = () => {
        if (estado.chartHover?.a === a && estado.chartHover?.b === b) {
          estado.chartHover = null;
          estado.update();
        }
      };
      linea.addEventListener("pointerenter", activar);
      linea.addEventListener("pointerleave", apagar);
    }

    panel.append(cabeza, cuerpo);
  };

  estado.on(() => {
    if (!panel.hidden && estado.ChartMode && !carta) pintarLista();
    if (!panel.hidden && !estado.ChartMode && carta) {
      carta = null;
      pintarLista();
    }
  });

  // Pinta la lista ahora y, al cambiar de idioma, lo que se esté viendo.
  textos.pintar(() => (carta ? pintarCarta() : pintarLista()));
  return {
    alternar: () => (panel.hidden ? abrir() : cerrar()),
    abrir,
    cerrar,
    abierto: () => !panel.hidden,
  };
}

/* ------------------------------ piezas SVG ------------------------------- */

function punto(angulo: number, radio: number, centro = 160): [number, number] {
  // 0° de la carta (Aries) a la izquierda, sentido antihorario como en la rueda.
  const a = ((180 - angulo) * Math.PI) / 180;
  return [centro + radio * Math.cos(a), centro - radio * Math.sin(a)];
}

function rueda(carta: Carta, textos: Textos): string {
  const R = 148;
  const signos: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const [x1, y1] = punto(i * 30, R);
    const [x2, y2] = punto(i * 30, R - 18);
    const [gx, gy] = punto(i * 30 + 15, R - 9);
    signos.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="linea" />`);
    signos.push(`<text x="${gx}" y="${gy}" class="signo">${SIGNO[i]}</text>`);
  }
  const cuspides = carta.cusps
    .map((c, i) => {
      const [x1, y1] = punto(c, R - 18);
      const [x2, y2] = punto(c, 52);
      const [tx, ty] = punto(c, R - 32);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${i % 3 === 0 ? "cuspide fuerte" : "cuspide"}"/><text x="${tx}" y="${ty}" class="numero">${i + 1}</text>`;
    })
    .join("");
  const cuerpos = Object.entries(carta.bodies)
    .map(([id, b]) => {
      const [x, y] = punto(b.lon, 78);
      return `<text x="${x}" y="${y}" class="glifo ${id === "sun" ? "sol" : id === "moon" ? "luna" : ""}">${GLIFO[id] ?? id}</text>`;
    })
    .join("");
  const marcas = [carta.asc, carta.mc]
    .filter((v): v is number => v !== null)
    .map((v, i) => {
      const [x1, y1] = punto(v, R);
      const [x2, y2] = punto(v, R - 30);
      const [tx, ty] = punto(v, R + 12);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="eje"/><text x="${tx}" y="${ty}" class="eje-texto">${i === 0 ? "AC" : "MC"}</text>`;
    })
    .join("");
  const aspectos = carta.aspects
    .map((a) => {
      const A = carta.bodies[a.a];
      const B = carta.bodies[a.b];
      if (!A || !B) return "";
      const [x1, y1] = punto(A.lon, 92);
      const [x2, y2] = punto(B.lon, 92);
      const clase = a.kind === "tri" || a.kind === "sext" ? "armonico" : a.kind === "conj" ? "conjuncion" : "tenso";
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="aspecto ${clase}" data-a="${a.a}" data-b="${a.b}" data-kind="${a.kind}"/>`;
    })
    .join("");

  return `<svg viewBox="0 0 320 320" class="rueda" role="img" aria-label="${textos.t("web.c_wheel")}">
    <circle cx="160" cy="160" r="${R}" class="aro"/><circle cx="160" cy="160" r="${R - 18}" class="aro"/>
    ${signos.join("")}${cuspides}${aspectos}${cuerpos}${marcas}
  </svg>`;
}

function tablaCuerpos(carta: Carta, textos: Textos): string {
  const filas = Object.entries(carta.bodies)
    .map(([id, b]) => {
      const signo = SIGNO[b.sign] ?? "";
      return `<tr><th scope="row"><span class="glifo-inline">${GLIFO[id] ?? id}</span> ${textos.t(`chart_body_${id}`)}</th>
        <td>${grados(b.deg_in_sign)} <span class="signo-inline" title="${textos.t(`chart_sign_${SIGNO_CLAVE[b.sign]}`)}">${signo}</span></td>
        <td>${b.house || "—"}</td><td>${b.retrograde ? "℞" : ""}</td></tr>`;
    })
    .join("");
  return `<section><h3>${textos.t("web.c_positions")}</h3><table class="tabla-carta"><thead><tr><th scope="col">${textos.t("web.c_body")}</th><th scope="col">${textos.t("web.c_position")}</th><th scope="col">${textos.t("web.c_house")}</th><th scope="col"></th></tr></thead><tbody>${filas}</tbody></table></section>`;
}

function tablaAspectos(carta: Carta, textos: Textos): string {
  if (carta.aspects.length === 0) return `<section><h3>${textos.t("web.c_aspects")}</h3><p class="vacio">${textos.t("web.c_no_aspects")}</p></section>`;
  const filas = carta.aspects
    .map(
      (a) =>
        `<li><span class="glifo-inline">${GLIFO[a.a] ?? a.a}</span> ${ASPECTO[a.kind as keyof typeof ASPECTO] ?? a.kind} <span class="glifo-inline">${GLIFO[a.b] ?? a.b}</span> <span class="orbes">${a.orb.toFixed(1)}°</span></li>`,
    )
    .join("");
  return `<section><h3>${textos.t("web.c_aspects")}</h3><p class="vacio">${textos.t("chart_aspect_hint")}</p><ul class="lista-aspectos">${filas}</ul></section>`;
}

function balance(carta: Carta, textos: Textos): string {
  const celdas: string[] = [];
  for (const el of ELEMENTOS) {
    for (const mo of MODALIDADES) {
      const lista = carta.elements[el]?.[mo] ?? [];
      celdas.push(`<div class="celda"><span>${textos.t(`chart_el_${el}`)} · ${textos.t(`chart_mod_${mo}`)}</span><b>${lista.length}</b></div>`);
    }
  }
  return `<section><h3>${textos.t("web.c_balance")}</h3><div class="balance">${celdas.join("")}</div></section>`;
}

function gematria(nombre: string, cifrados: Cifrado[], textos: Textos): HTMLElement {
  const seccion = document.createElement("section");
  const valores = todosLosValores(nombre, cifrados);
  seccion.innerHTML = `<h3>${textos.t("web.c_gematria")} «${nombre}»</h3><div class="balance">${valores
    .map((v) => `<div class="celda"><span>${v.name}</span><b>${v.total}</b></div>`)
    .join("")}</div>`;
  return seccion;
}

export { jdDePerfil };
