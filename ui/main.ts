/**
 * main.ts — arranque: lee el estado de la URL, pinta la paleta, abre la escena y
 * monta el HUD.
 *
 * Estado por URL (reproducible para capturas y pruebas):
 *   ?state=<JSON codificado>   mismo JSON que "Copiar estado" de Godot
 *   ?fecha=AAAA-MM-DDTHH:MM    fecha UTC
 *   ?forma=disc|rect|sphere
 *   ?lat=..&lng=..             observador
 *   ?capa=estrellas            enciende una capa (repetible)
 *   ?pausa=1                   no arranca reproduciendo
 */

import { desdePartes } from "../core/fechas";
import { esForma } from "../core/geometria-mundo";
import { Estado, type EstadoGuardado } from "../sim/estado";
import { Escena } from "../world/escena";
import "./hud.css";
import { crearHud } from "./hud";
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
const hud = document.getElementById("hud");
if (!lienzo || !hud) throw new Error("faltan #lienzo o #hud en el documento");

const escena = new Escena(lienzo, estado);
crearHud(hud, estado);

// Para depurar desde la consola del navegador.
Object.assign(window, { earthsim: { estado, escena } });
