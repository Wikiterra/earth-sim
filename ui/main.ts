/**
 * main.ts — arranque: lee el estado de la URL, carga los datos (demos y textos),
 * pinta la paleta, abre la escena y monta el HUD.
 *
 * Estado por URL (reproducible para capturas y pruebas):
 *   ?state=<JSON codificado>   mismo JSON que "Copiar estado" de Godot
 *   ?fecha=AAAA-MM-DDTHH:MM    fecha UTC
 *   ?forma=disc|rect|sphere
 *   ?lat=..&lng=..             observador
 *   ?capa=estrellas|domo       enciende una capa
 *   ?demo=N                    arranca la demo N (0..5)
 *   ?horizonte=1&altura=100    modo Horizonte, con la altura del ojo en metros
 *   ?lang=es|en|de             idioma de la interfaz
 */

import demoUrl from "../data/demos.json?url";
import cifradosUrl from "../data/ciphers.json?url";
import deltaTUrl from "../data/delta_t.json?url";
import estrellasUrl from "../data/stars.json?url";
import preajustesUrl from "../data/historical.json?url";
import csvAleman from "../i18n/de.csv?raw";
import csvDemo from "../i18n/demo.csv?raw";
import csvUi from "../i18n/ui.csv?raw";
import csvWeb from "../i18n/web.csv?raw";
import { desdePartes } from "../core/fechas";
import { esForma } from "../core/geometria-mundo";
import { deltaTDeTabla, type TablaDeltaT } from "../core/efemerides";
import { EfemeridesPorPartes, type IndiceShards } from "../core/efemerides-shards";
import type { Cifrado } from "../core/gematria";
import type { EstrellaFija } from "../core/natal";
import { Estado, type EstadoGuardado } from "../sim/estado";
import { Reproductor, type Demo } from "../sim/reproductor";
import { SesionCarta, type Preajuste } from "../sim/carta";
import { Escena } from "../world/escena";
import "./carta.css";
import "./hud.css";
import { crearPanelCarta, type PanelCarta } from "./carta";
import { crearPanelParametros } from "./parametros";
import { crearTutorial } from "./tutorial";
import { crearHud, type Hud } from "./hud";
import { crearTextos, idiomaInicial, tablaTextos } from "./textos";
import { crearPalanca } from "./palanca";
import { crearAltitud } from "./altitud";
import { medirMarco } from "./paneles";
import { crearPreferencias } from "./preferencias";
import { crearPanelHorizonte } from "./panel-horizonte";
import { aplicarTokens, temaGuardado } from "./tokens";

function estadoDesdeUrl(): Estado {
  const params = new URLSearchParams(window.location.search);

  const crudo = params.get("state");
  if (crudo) {
    try {
      const texto = crudo.startsWith("{") ? crudo : atob(crudo.replace(/-/g, "+").replace(/_/g, "/"));
      return new Estado(JSON.parse(texto) as Partial<EstadoGuardado>);
    } catch {
      /* JSON inválido: se cae al estado por defecto */
    }
  }

  const inicial: Partial<EstadoGuardado> = {};

  const fecha = params.get("fecha");
  const m = fecha ? /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(fecha) : null;
  if (m) {
    inicial.DateTime = desdePartes(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 12), Number(m[5] ?? 0));
  }

  const forma = params.get("forma");
  if (esForma(forma)) inicial.WorldShape = forma;

  const lat = Number(params.get("lat"));
  const lng = Number(params.get("lng"));
  if (Number.isFinite(lat) && params.has("lat")) inicial.ObserverLat = lat;
  if (Number.isFinite(lng) && params.has("lng")) inicial.ObserverLong = lng;

  const capas = params.getAll("capa");
  if (capas.includes("estrellas")) inicial.ShowStars = true;
  if (capas.includes("domo")) inicial.ShowDomeGrid = true;

  if (params.has("horizonte")) {
    inicial.WalkMode = true;
    inicial.HorizonMode = true;
  }
  const altura = Number(params.get("altura"));
  if (Number.isFinite(altura) && params.has("altura")) inicial.WalkAltitude = altura;

  return new Estado(inicial);
}

const estado = estadoDesdeUrl();
aplicarTokens(temaGuardado());

const lienzo = document.getElementById("lienzo");
const hudRaiz = document.getElementById("hud");
if (!lienzo || !hudRaiz) throw new Error("faltan #lienzo o #hud en el documento");

// Datos: demos, textos, precargados de la carta, estrellas y efemérides por
// partes. El binario completo (10,5 MB) no se descarga nunca en el navegador.
const [demosJson, textos, preajustes, estrellas, deltaT, indiceShards, cifrados] = await Promise.all([
  fetch(demoUrl).then((r) => r.json() as Promise<{ demos: Demo[] }>),
  Promise.resolve(crearTextos(tablaTextos([csvUi, csvDemo, csvWeb, csvAleman]), idiomaInicial(window.location.search, navigator.language))),
  fetch(preajustesUrl).then((r) => r.json() as Promise<Preajuste[]>),
  fetch(estrellasUrl).then((r) => r.json() as Promise<EstrellaFija[]>),
  fetch(deltaTUrl).then((r) => r.json() as Promise<TablaDeltaT>),
  fetch(new URL("efemerides/indice.json", document.baseURI).href).then((r) => r.json() as Promise<IndiceShards>),
  fetch(cifradosUrl).then((r) => r.json() as Promise<Cifrado[]>),
]);

estado.estrellasCatalogo = estrellas;
const efemeridesPorPartes = new EfemeridesPorPartes(indiceShards, new URL("efemerides", document.baseURI).href);
const sesionCarta = new SesionCarta({
  estado,
  preajustes,
  estrellas,
  partes: async () => ({ efemerides: efemeridesPorPartes, deltaTDays: (jd: number) => deltaTDeTabla(deltaT, jd) }),
});

let hud: Hud | null = null;
let panel: PanelCarta | null = null;
const preferencias = crearPreferencias(() => textos.repintar());
const panelParametros = crearPanelParametros(document.body, estado, textos, preferencias);
const tutorial = crearTutorial(document.body, textos);
const textoDemo = (clave: string) => (clave.startsWith("demo.") ? textos.t(clave) : clave);

const reproductor = new Reproductor(estado, demosJson.demos, () => hud?.actualizar());
const escena = new Escena(lienzo, estado, { porFotograma: (dt) => reproductor.step(dt) });
hud = crearHud(hudRaiz, estado, {
  reproductor,
  textos,
  preferencias,
  textoDemo,
  nombreCarta: () => panel?.nombre() ?? "",
  alAbrirCarta: () => panel?.alternar(),
  alAbrirParametros: () => panelParametros.alternar(),
  alAbrirTutorial: () => tutorial.alternar(),
  alZoom: (factor) => escena.acercar(factor),
});
medirMarco(hud.barra, hud.pie);
crearPalanca(hud.pie, estado, textos, (adelante, lateral) =>
  escena.empujar(adelante, lateral),
);
crearAltitud(hudRaiz, estado, textos, preferencias);
crearPanelHorizonte(hudRaiz, estado, textos, preferencias);
textos.pintar(() => {
  document.documentElement.lang = textos.idioma;
});
panel = crearPanelCarta(document.body, {
  estado,
  sesion: sesionCarta,
  preajustes,
  cifrados,
  textos,
});

const defecto = new URLSearchParams(window.location.search).get("demo");
if (defecto !== null) reproductor.start(Number(defecto));

// Para depurar desde la consola del navegador.
Object.assign(window, { earthsim: { estado, escena, reproductor, textos, sesionCarta, panel } });
