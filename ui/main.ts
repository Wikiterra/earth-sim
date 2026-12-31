/**
 * main.ts — arranque: lee el estado de la URL, carga los datos (demos y textos),
 * pinta la paleta, abre la escena y monta el HUD.
 *
 * El estado se escribe en la URL (`sim/url-state.ts`) y se lee al arrancar:
 *   ?state=<JSON codificado>   el JSON que copia Godot
 *   ?date=AAAA-MM-DDTHH:MM     fecha UTC
 *   ?shape=disc|rect|sphere
 *   ?lat=..&lng=..             observador
 *   ?layer=stars|dome          enciende una capa
 *   ?demo=N                    arranca la demo N (0..5)
 *   ?horizon=1&height=100      modo Horizonte, con la altura del ojo en metros
 *   ?lang=es|en|de             idioma de la interfaz
 */

import { greenwichNoon } from "../core/solar";
import { shiftClock } from "../core/demos";
import demosUrl from "../data/demos.json?url";
import ciphersUrl from "../data/ciphers.json?url";
import deltaTUrl from "../data/delta_t.json?url";
import starsUrl from "../data/stars.json?url";
import presetsUrl from "../data/historical.json?url";
import csvAleman from "../i18n/de.csv?raw";
import csvDemo from "../i18n/demo.csv?raw";
import csvUi from "../i18n/ui.csv?raw";
import csvWeb from "../i18n/web.csv?raw";
import { fromParts, UNIX_DAYS_TO_EPOCH } from "../core/dates";
import { isShape } from "../core/world-geometry";
import { deltaTFromTable, type DeltaTTable } from "../core/ephemeris";
import { ShardedEphemeris, type ShardIndex } from "../core/ephemeris-shards";
import type { Cipher } from "../core/gematria";
import type { FixedStar } from "../core/natal";
import { SimState, type SavedState } from "../sim/state";
import { DemoPlayer, type Demo } from "../sim/demo-player";
import { ChartSession, type Preset } from "../sim/chart-session";
import { fromQuery, fromStored, toQuery, toStored } from "../sim/url-state";
import { OrbitalScene } from "../world/scene";
import "./chart.css";
import "./styles/index.css";
import { createChartPanel, type ChartPanel } from "./chart";
import { createParamsPanel } from "./params-panel";
import { createTutorial } from "./tutorial";
import { createHud, type Hud } from "./hud";
import { createI18n, initialLanguage, textTable } from "./i18n";
import { registerServiceWorker } from "./install";
import { createJoystick } from "./joystick";
import { createMinimap } from "./minimap";
import { createCameraBar } from "./camera-bar";
import { createFlightPad } from "./flight-pad";
import { measureChrome } from "./panels";
import { createPreferences } from "./preferences";
import { createHorizonPanel } from "./horizon-panel";
import { createCompactLayout } from "./compact";
import { migrateStorage } from "./storage-migration";
import { applyTokens, savedTheme } from "./tokens";

const startTime = Date.now() / 86_400_000 - UNIX_DAYS_TO_EPOCH;

/** Si el arranque falla (por ejemplo, sin red), el aviso de carga lo dice en vez de quedarse girando. */
const BOOT_ERRORS: Record<string, string> = {
  es: "No se pudo cargar Earth Sim. Comprueba la conexión y recarga la página.",
  en: "Earth Sim couldn’t load. Check your connection and reload the page.",
  de: "Earth Sim konnte nicht geladen werden. Prüfe die Verbindung und lade die Seite neu.",
};
function showBootError(): void {
  const boot = document.getElementById("boot");
  if (!boot) return;
  const requested = new URLSearchParams(window.location.search).get("lang");
  const language = (requested ?? navigator.language ?? "es").slice(0, 2).toLowerCase();
  boot.textContent = BOOT_ERRORS[language] ?? BOOT_ERRORS.en!;
  boot.classList.add("error");
}
window.addEventListener("unhandledrejection", showBootError);
window.addEventListener("error", showBootError);

const VIEW_KEY = "earthsim:view";

function readView(): string | null {
  try {
    return localStorage.getItem(VIEW_KEY);
  } catch {
    return null;
  }
}

function stateFromUrl(): SimState {
  const params = new URLSearchParams(window.location.search);

  const raw = params.get("state");
  if (raw) {
    try {
      const text = raw.startsWith("{") ? raw : atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
      return new SimState(JSON.parse(text) as Partial<SavedState>);
    } catch {
      /* JSON inválido: se cae al estado por defecto */
    }
  }

  // Primero lo guardado en este navegador y encima lo que diga el enlace.
  const defaults = new SimState().toJSON();
  const initial: Partial<SavedState> = { ...fromStored(readView(), defaults), ...fromQuery(window.location.search, defaults) };

  // Atajos y nombres antiguos que siguen entrando.
  const date = params.get("fecha");
  const m = date ? /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(date) : null;
  if (m) {
    initial.DateTime = fromParts(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 12), Number(m[5] ?? 0));
  }
  const oldShape = params.get("forma");
  if (isShape(oldShape)) initial.WorldShape = oldShape;

  const layers = [...params.getAll("layer"), ...params.getAll("capa")];
  if (layers.includes("stars") || layers.includes("estrellas")) initial.ShowStars = true;
  if (layers.includes("dome") || layers.includes("domo")) initial.ShowDomeGrid = true;

  if (params.has("horizon") || params.has("horizonte")) {
    initial.WalkMode = true;
    initial.HorizonMode = true;
  }
  const rawHeight = params.get("height") ?? params.get("altura");
  const height = Number(rawHeight);
  if (Number.isFinite(height) && rawHeight !== null) initial.WalkAltitude = height;

  // Sin fecha en la URL ni demo, se abre en el momento actual.
  if (initial.DateTime === undefined && !params.has("demo")) initial.DateTime = startTime;

  return new SimState(initial);
}

try {
  migrateStorage(localStorage);
} catch {
  /* sin almacenamiento: no hay nada que migrar */
}

if (import.meta.env.PROD) registerServiceWorker();

const state = stateFromUrl();
applyTokens(savedTheme());

const boot = document.getElementById("boot");
const canvasHost = document.getElementById("canvas-host");
const hudRoot = document.getElementById("hud");
if (!canvasHost || !hudRoot) throw new Error("faltan #canvas-host o #hud en el documento");

// Datos: demos, textos, precargados de la carta, estrellas y efemérides por
// partes. El binario completo (10,5 MB) no se descarga nunca en el navegador.
const [demosData, i18n, presets, stars, deltaT, shardIndex, ciphers] = await Promise.all([
  fetch(demosUrl).then((r) => r.json() as Promise<{ demos: Demo[] }>),
  Promise.resolve(createI18n(textTable([csvUi, csvDemo, csvWeb, csvAleman]), initialLanguage(window.location.search, navigator.language))),
  fetch(presetsUrl).then((r) => r.json() as Promise<Preset[]>),
  fetch(starsUrl).then((r) => r.json() as Promise<FixedStar[]>),
  fetch(deltaTUrl).then((r) => r.json() as Promise<DeltaTTable>),
  fetch(new URL("efemerides/indice.json", document.baseURI).href).then((r) => r.json() as Promise<ShardIndex>),
  fetch(ciphersUrl).then((r) => r.json() as Promise<Cipher[]>),
]);

state.catalogStars = stars;
const shardedEphemeris = new ShardedEphemeris(shardIndex, new URL("efemerides", document.baseURI).href);
const chartSession = new ChartSession({
  state,
  presets,
  stars,
  toParts: async () => ({ ephemeris: shardedEphemeris, deltaTDays: (jd: number) => deltaTFromTable(deltaT, jd) }),
});

// La hora de apertura no se escribe en la URL: recargar vuelve a «ahora».
const initialState = { ...new SimState().toJSON(), DateTime: startTime };

let hud: Hud | null = null;
let panel: ChartPanel | null = null;
const preferences = createPreferences(() => i18n.repaint());
const tutorial = createTutorial(document.body, i18n);
const demoText = (key: string) => (key.startsWith("demo.") ? i18n.t(key) : key);

// La demo del equinoccio promete orto al este y ocaso al oeste: sus horas pasan al Sol real.
const EQUINOX = fromParts(2017, 3, 20, 12, 0);
const equationOfTime = greenwichNoon(EQUINOX) - EQUINOX;
const demos = demosData.demos.map((demo) => (demo.name === "Equinox" ? shiftClock(demo, equationOfTime) : demo));
const player = new DemoPlayer(state, demos, () => hud?.refresh());
const scene = new OrbitalScene(canvasHost, state, { onFrame: (dt) => player.step(dt) });
hud = createHud(hudRoot, state, {
  player,
  i18n,
  preferences,
  demoText,
  chartName: () => panel?.label() ?? "",
  laserOn: () => scene.powers.laser,
  // El enlace para compartir lleva siempre la fecha: quien lo abre ve el mismo instante.
  shareLink: () => {
    const query = toQuery(state.toJSON(), { ...initialState, DateTime: Number.NaN });
    return `${window.location.origin}${window.location.pathname}${query}`;
  },
  onOpenChart: () => panel?.toggle(),
  chartOpen: () => panel?.isOpen() ?? false,
  onOpenTutorial: () => tutorial.toggle(),
  onZoom: (factor) => scene.zoomBy(factor),
  onDrop: (x, y) => scene.dropWalker(x, y),
});
measureChrome(hud.topBar, hud.footer);
createParamsPanel(hud.params, state, i18n, preferences);
createMinimap(hudRoot, state, i18n);
// Una sola palanca; para mirar se arrastra la escena.
createJoystick(hud.footer, state, i18n, (forward, strafe) => scene.push(forward, strafe));
createFlightPad(hudRoot, state, i18n, scene);
const horizonPanel = createHorizonPanel(hudRoot, state, i18n, preferences);
scene.onAim((info) => {
  hud?.setAim(info);
  horizonPanel.setAim(info);
});
hud.footer.append(createCameraBar(state, i18n, preferences, () => scene.cameraInfo()));
i18n.paint(() => {
  document.documentElement.lang = i18n.language;
});
panel = createChartPanel(hud.readout, {
  onToggle: () => hud?.refresh(),
  state,
  session: chartSession,
  presets,
  ciphers,
  i18n,
});
createCompactLayout(hudRoot, state, i18n);

const defaultDemo = new URLSearchParams(window.location.search).get("demo");
// Con un fotograma ya pintado se quita el aviso de carga y arranca la demo de la
// URL: antes, los ajustes del arranque la paraban nada más empezar.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    boot?.remove();
    if (defaultDemo !== null) player.start(Number(defaultDemo));
  }),
);

// La URL sigue al estado, cuando deja de cambiar.
let urlTimer = 0;
state.on(() => {
  window.clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => {
    const query = toQuery(state.toJSON(), initialState, window.location.search);
    window.history.replaceState(null, "", `${window.location.pathname}${query}`);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(toStored(state.toJSON(), initialState)));
    } catch {
      /* sin almacenamiento: la vista no se recuerda */
    }
  }, 400);
});

// Para depurar desde la consola del navegador.
Object.assign(window, { earthsim: { state, scene, player, i18n, chartSession, panel } });
