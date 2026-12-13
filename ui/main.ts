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
 */

import demoUrl from "../data/demos.json?url";
import csvDemo from "../i18n/demo.csv?raw";
import csvUi from "../i18n/ui.csv?raw";
import { desdePartes } from "../core/fechas";
import { esForma } from "../core/geometria-mundo";
import { Estado, type EstadoGuardado } from "../sim/estado";
import { Reproductor, type Demo } from "../sim/reproductor";
import { Escena } from "../world/escena";
import "./hud.css";
import { crearHud, type Hud } from "./hud";
import { crearTextos, tablaTextos } from "./textos";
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

  return new Estado(inicial);
}

const estado = estadoDesdeUrl();
aplicarTokens(temaGuardado());

const lienzo = document.getElementById("lienzo");
const hudRaiz = document.getElementById("hud");
if (!lienzo || !hudRaiz) throw new Error("faltan #lienzo o #hud en el documento");

// Datos: demos (130 KB) y textos (CSV de Godot). El mapa y las efemérides van
// aparte: el mapa se rasteriza al arrancar y las efemérides solo al abrir la carta.
const [demosJson, textos] = await Promise.all([
  fetch(demoUrl).then((r) => r.json() as Promise<{ demos: Demo[] }>),
  Promise.resolve(crearTextos(tablaTextos([csvUi, csvDemo]))),
]);

let hud: Hud | null = null;
const textoDemo = (clave: string) => (clave.startsWith("demo.") ? textos.t(clave) : clave);

const reproductor = new Reproductor(estado, demosJson.demos, () => hud?.actualizar());
const escena = new Escena(lienzo, estado, { porFotograma: (dt) => reproductor.step(dt) });
hud = crearHud(hudRaiz, estado, { reproductor, textos, textoDemo });

const defecto = new URLSearchParams(window.location.search).get("demo");
if (defecto !== null) reproductor.start(Number(defecto));

// Para depurar desde la consola del navegador.
Object.assign(window, { earthsim: { estado, escena, reproductor, textos } });
