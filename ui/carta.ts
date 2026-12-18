/**
 * carta.ts — panel de carta natal.
 *
 * Ocupa el mismo sitio que los demás paneles, entre la barra y el pie. Sin
 * carta: pestañas de precargadas, propias (en localStorage) y nueva. Con carta:
 * la rueda (SVG, con la geometría de la ficha de Godot), sus capas en 3D y
 * pestañas de posiciones, aspectos, balance y gematría. Abrir una carta lleva
 * la simulación a la fecha y el lugar del nacimiento.
 */

import type { Carta } from "../core/natal";
import type { Cifrado } from "../core/gematria";
import { todosLosValores } from "../core/gematria";
import type { Estado } from "../sim/estado";
import { boton, cabezaPanel, nodo, segmentado } from "./dom";
import { crearHoja, type Hoja } from "./paneles";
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

export interface PanelCarta extends Hoja {
  /** Nombre de la carta abierta, para la lectura del HUD. */
  nombre(): string;
}

const PESTANAS_LISTA = ["presets", "mine", "new"] as const;
type PestanaLista = (typeof PESTANAS_LISTA)[number];
const PESTANAS_CARTA = ["positions", "aspects", "balance", "gematria"] as const;
type PestanaCarta = (typeof PESTANAS_CARTA)[number];

const CAPAS_CARTA = [
  ["ShowPlanets", "chart_layer_planets"],
  ["ShowZodiac", "chart_layer_zodiac"],
  ["ShowCatalogStars", "chart_layer_catalog"],
] as const;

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
  const panel = nodo("aside", "panel-carta");
  textos.pintar(() => panel.setAttribute("aria-label", textos.t("web.c_title")));
  raiz.append(panel);
  const t = (clave: string) => textos.t(`web.${clave}`);

  let carta: Carta | null = null;
  let pestanaLista: PestanaLista = "presets";
  let pestanaCarta: PestanaCarta = "positions";
  let filtro = "";

  const hoja = crearHoja(panel, (abierto) => {
    if (abierto) pintar();
  });

  /** Nombre del precargado en el idioma vigente; sin traducción, en inglés. */
  const nombrePreajuste = (p: Preajuste) => {
    if (textos.idioma === "es") return p.name_es || p.name_en;
    const clave = `preset.${p.id}`;
    const traducido = textos.idioma === "de" ? textos.t(clave) : clave;
    return traducido === clave ? p.name_en || p.name_es : traducido;
  };

  const nombre = () => {
    const perfil = leerPerfiles().find((p) => p.id === estado.ChartProfileId);
    const preajuste = opciones.preajustes.find((p) => p.id === estado.ChartProfileId);
    return perfil?.name ?? (preajuste ? nombrePreajuste(preajuste) : t("chart"));
  };

  const abrirCarta = (nueva: Carta | null) => {
    if (!nueva) return;
    carta = nueva;
    pintar();
    panel.scrollTop = 0;
  };

  const pestanas = <T extends string>(ids: readonly T[], actual: T, clave: (id: T) => string, alElegir: (id: T) => void) => {
    const grupo = segmentado(ids, alElegir);
    grupo.caja.classList.add("pestanas");
    for (const id of ids) grupo.botones[id].textContent = textos.t(clave(id));
    grupo.marcar(actual);
    return grupo.caja;
  };

  const listaPreajustes = () => {
    const buscador = nodo("input");
    buscador.type = "search";
    buscador.value = filtro;
    buscador.placeholder = t("c_search");
    buscador.setAttribute("aria-label", t("c_search_label"));

    const lista = nodo("ul", "lista-cartas");
    const pintarFilas = () => {
      const buscado = filtro.toLowerCase();
      lista.replaceChildren();
      for (const p of opciones.preajustes) {
        const quien = nombrePreajuste(p);
        if (buscado && !`${quien} ${p.date_text} ${p.place}`.toLowerCase().includes(buscado)) continue;
        const b = boton();
        const titulo = nodo("strong");
        titulo.textContent = quien;
        const datos = nodo("span");
        datos.textContent = `${p.date_text} · ${p.place}`;
        const fiabilidad = nodo("em");
        fiabilidad.textContent = p.reliability;
        fiabilidad.title = `${t("c_reliability")}: ${textos.t(`chart_rel_${p.reliability}`)}`;
        b.append(titulo, datos, fiabilidad);
        b.addEventListener("click", () => abrirCarta(sesion.abrirPreajuste(p.id)));
        const li = nodo("li");
        li.append(b);
        lista.append(li);
      }
      if (lista.children.length === 0) {
        const vacio = nodo("li", "vacio");
        vacio.textContent = t("c_no_results");
        lista.append(vacio);
      }
    };
    buscador.addEventListener("input", () => {
      filtro = buscador.value;
      pintarFilas();
    });
    pintarFilas();
    return [buscador, lista];
  };

  const listaPerfiles = () => {
    const perfiles = nodo("div", "perfiles");
    const guardados = leerPerfiles();
    if (guardados.length === 0) {
      const vacio = nodo("p", "vacio");
      vacio.textContent = t("c_no_profiles");
      perfiles.append(vacio);
    }
    for (const perfil of guardados) {
      const b = boton(perfil.name);
      b.addEventListener("click", async () => {
        b.disabled = true;
        const nueva = await sesion.abrirPerfil(perfil);
        b.disabled = false;
        abrirCarta(nueva);
      });
      perfiles.append(b);
    }
    return [perfiles];
  };

  const formulario = () => {
    const form = nodo("form", "form-carta");
    form.innerHTML = `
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
        guardarPerfiles([...leerPerfiles().filter((p) => p.name !== perfil.name), perfil]);
        abrirCarta(resultado);
      });
    });
    return [form];
  };

  const pintarLista = () => {
    const { cabeza, encabezado } = cabezaPanel(textos_, null, () => hoja.cerrar());
    encabezado.textContent = t("c_title");
    const contenido = nodo("div", "cuerpo-carta");
    const vistas = { presets: listaPreajustes, mine: listaPerfiles, new: formulario };
    contenido.append(...vistas[pestanaLista]());
    panel.replaceChildren(
      cabeza,
      pestanas(PESTANAS_LISTA, pestanaLista, (id) => `web.c_tab_${id}`, (id) => {
        pestanaLista = id;
        pintar();
      }),
      contenido,
    );
  };

  const pintarCarta = (actual: Carta) => {
    const { cabeza, encabezado } = cabezaPanel(textos_, null, () => hoja.cerrar());
    encabezado.textContent = nombre();
    const perfil = leerPerfiles().find((p) => p.id === estado.ChartProfileId);
    const preajuste = opciones.preajustes.find((p) => p.id === estado.ChartProfileId);

    const ficha = nodo("p", "ficha-carta");
    ficha.textContent = preajuste
      ? `${preajuste.date_text} · ${preajuste.place}`
      : perfil
        ? `${perfil.year}-${perfil.month}-${perfil.day} · ${perfil.lat}°, ${perfil.lon}°`
        : "";

    const acciones = nodo("div", "acciones");
    const volver = boton(t("c_other"));
    volver.addEventListener("click", () => {
      carta = null;
      pintar();
    });
    const salir = boton(t("c_exit"));
    salir.className = "principal";
    salir.addEventListener("click", () => {
      carta = null;
      sesion.salir();
      hoja.cerrar();
    });
    acciones.append(volver, salir);

    // Las capas 3D de la carta son de la vista orbital.
    const capas = nodo("div", "capas-carta");
    capas.setAttribute("role", "group");
    capas.setAttribute("aria-label", t("c_layers"));
    for (const [clave, texto] of CAPAS_CARTA) {
      const b = boton(t(texto));
      b.setAttribute("aria-pressed", String(estado[clave]));
      b.addEventListener("click", () => {
        estado[clave] = !estado[clave];
        b.setAttribute("aria-pressed", String(estado[clave]));
        estado.update();
      });
      capas.append(b);
    }
    capas.hidden = estado.WalkMode;

    const rueda_ = nodo("div");
    rueda_.innerHTML = rueda(actual, textos);
    for (const linea of rueda_.querySelectorAll<SVGLineElement>(".aspecto")) {
      // Arco del aspecto bajo el puntero en la rueda (capa 3D chart_aspect).
      const a = linea.dataset.a ?? "";
      const b = linea.dataset.b ?? "";
      const kind = linea.dataset.kind ?? "";
      linea.addEventListener("pointerenter", () => {
        estado.chartHover = { a, b, kind };
        estado.update();
      });
      linea.addEventListener("pointerleave", () => {
        if (estado.chartHover?.a === a && estado.chartHover?.b === b) {
          estado.chartHover = null;
          estado.update();
        }
      });
    }

    // La gematría solo tiene sentido con un nombre propio.
    const ids = PESTANAS_CARTA.filter((id) => id !== "gematria" || perfil);
    if (!ids.includes(pestanaCarta)) pestanaCarta = "positions";
    const contenido = nodo("div", "cuerpo-carta");
    if (pestanaCarta === "gematria" && perfil) contenido.append(gematria(perfil.name, opciones.cifrados, textos));
    else if (pestanaCarta === "aspects") contenido.innerHTML = tablaAspectos(actual, textos);
    else if (pestanaCarta === "balance") contenido.innerHTML = balance(actual, textos);
    else contenido.innerHTML = tablaCuerpos(actual, textos);

    panel.replaceChildren(
      cabeza,
      ficha,
      acciones,
      capas,
      rueda_,
      pestanas(ids, pestanaCarta, (id) => `web.c_${id}`, (id) => {
        pestanaCarta = id;
        const desplazado = panel.scrollTop;
        pintar();
        panel.scrollTop = desplazado;
      }),
      contenido,
    );
  };

  const textos_ = sinRegistro(textos);
  const pintar = () => (carta ? pintarCarta(carta) : pintarLista());

  // Solo se repinta al entrar o salir del modo Carta o de Explorar: así no se
  // pierde lo que se esté tecleando.
  let modo = "";
  estado.on(() => {
    const nuevo = `${estado.ChartMode}|${estado.WalkMode}`;
    if (nuevo === modo) return;
    modo = nuevo;
    // Cambiar la fecha a mano saca del modo Carta.
    if (!estado.ChartMode) carta = null;
    if (hoja.abierto()) pintar();
  });

  // Al cambiar de idioma se repinta lo que se esté viendo.
  textos.pintar(pintar);
  return { ...hoja, nombre };
}

/**
 * El panel se rehace entero cada vez: sus piezas efímeras no deben quedarse
 * apuntadas para repintarse.
 */
function sinRegistro(textos: Textos): Textos {
  return {
    get idioma() {
      return textos.idioma;
    },
    t: (clave) => textos.t(clave),
    cambiar: (idioma) => textos.cambiar(idioma),
    pintar: (fn) => fn(),
    repintar: () => textos.repintar(),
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

  return `<svg viewBox="-10 -10 340 340" class="rueda" role="img" aria-label="${textos.t("web.c_wheel")}">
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
  return `<section><table class="tabla-carta"><thead><tr><th scope="col">${textos.t("web.c_body")}</th><th scope="col">${textos.t("web.c_position")}</th><th scope="col">${textos.t("web.c_house")}</th><th scope="col"></th></tr></thead><tbody>${filas}</tbody></table></section>`;
}

function tablaAspectos(carta: Carta, textos: Textos): string {
  if (carta.aspects.length === 0) return `<section><p class="vacio">${textos.t("web.c_no_aspects")}</p></section>`;
  const filas = carta.aspects
    .map(
      (a) =>
        `<li><span class="glifo-inline">${GLIFO[a.a] ?? a.a}</span> ${ASPECTO[a.kind as keyof typeof ASPECTO] ?? a.kind} <span class="glifo-inline">${GLIFO[a.b] ?? a.b}</span> <span class="orbes">${a.orb.toFixed(1)}°</span></li>`,
    )
    .join("");
  return `<section><p class="vacio">${textos.t("chart_aspect_hint")}</p><ul class="lista-aspectos">${filas}</ul></section>`;
}

function balance(carta: Carta, textos: Textos): string {
  const celdas: string[] = [];
  for (const el of ELEMENTOS) {
    for (const mo of MODALIDADES) {
      const lista = carta.elements[el]?.[mo] ?? [];
      celdas.push(`<div class="celda"><span>${textos.t(`chart_el_${el}`)} · ${textos.t(`chart_mod_${mo}`)}</span><b>${lista.length}</b></div>`);
    }
  }
  return `<section><div class="balance">${celdas.join("")}</div></section>`;
}

function gematria(nombre: string, cifrados: Cifrado[], textos: Textos): HTMLElement {
  const seccion = document.createElement("section");
  const valores = todosLosValores(nombre, cifrados);
  seccion.innerHTML = `<h3></h3><div class="balance">${valores
    .map((v) => `<div class="celda"><span>${v.name}</span><b>${v.total}</b></div>`)
    .join("")}</div>`;
  // El nombre lo escribe el usuario: como texto, nunca como HTML.
  seccion.querySelector("h3")!.textContent = `${textos.t("web.c_gematria")} «${nombre}»`;
  return seccion;
}

export { jdDePerfil };
