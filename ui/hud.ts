/**
 * hud.ts — la interfaz, con la disposición de Godot.
 *
 * Arriba: marca, menú de demos, dock, carta natal y reloj. Abajo: la barra de tiempo
 * (`timeline-bar.ts`). El dock lleva las capas, la geometría de la Tierra,
 * «Parámetros» y «Más» (`settings.ts`). Sobre el mapa, el muñeco de Street View,
 * los prismáticos, la brújula y el zoom. La carta va en la tarjeta de datos.
 */

import { createDateBar } from "./date-bar";
import { straightSight } from "../core/flat-sight";
import { greenwichNoon, nextEclipse, YEARS, type Eclipse } from "../core/solar";
import { createInstallEntry } from "./install";
import { toParts } from "../core/dates";
import { SHAPES, type Shape } from "../core/world-geometry";
import { horizonAt } from "../core/atmosphere";
import { shapeView } from "../core/shape-horizon";
import type { SimState } from "../sim/state";
import type { DemoPlayer } from "../sim/demo-player";
import { formatDistance, formatHeight } from "../core/units";
import { createSettingsMenu, createShortcutList } from "./settings";
import type { AimInfo } from "../core/aim";
import { button, bindLabel as rotularCon } from "./dom";
import { icon } from "./icons";
import type { Preferences } from "./preferences";
import { createTimeline } from "./timeline-bar";
import type { I18n } from "./i18n";

/** Iconos de los controles (glifos del sistema, sin fuentes extra). */
const ICONS = {
  sunDirection: "☀",
  moonValue: "☾",
  grid: "▦",
  shadow: "◐",
  dome: "⌂",
  personalDome: "◍",
  stars: "★",
  orbits: "◎",
  disc: "◉",
  rectangle: "▭",
  sphere: "●",
  layers: "▤",
} as const;

/** El icono que se arrastra al mapa para entrar a Explorar (superhéroe). */
const WALKER_SVG = icon("hero");

interface Layer {
  keys: Array<keyof SimState>;
  labelKey: string;
  help: string;
  icon: string;
  group: "layers" | "bodies" | "chart";
}

const LAYERS: Layer[] = [
  { keys: ["ShowFeGrid"], labelKey: "layer_grid", help: "layer_grid_tip", icon: ICONS.grid, group: "layers" },
  { keys: ["ShowShadow"], labelKey: "layer_shadow", help: "layer_shadow_tip", icon: ICONS.shadow, group: "layers" },
  { keys: ["ShowDomeGrid"], labelKey: "layer_dome", help: "layer_dome_tip", icon: ICONS.dome, group: "layers" },
  { keys: ["ShowSphere"], labelKey: "layer_pdome", help: "layer_pdome_tip", icon: ICONS.personalDome, group: "layers" },
  { keys: ["ShowClouds"], labelKey: "layer_clouds", help: "layer_clouds_tip", icon: "☁", group: "layers" },
  { keys: ["ShowStars"], labelKey: "layer_stars", help: "layer_stars_tip", icon: ICONS.stars, group: "layers" },
  { keys: ["ShowSun"], labelKey: "layer_sun", help: "layer_sun_tip", icon: ICONS.sunDirection, group: "bodies" },
  { keys: ["ShowMoon"], labelKey: "layer_moon", help: "layer_moon_tip", icon: ICONS.moonValue, group: "bodies" },
  {
    keys: ["ShowSunTrack", "ShowMoonTrack"],
    labelKey: "layer_orbits",
    help: "layer_orbits_tip",
    icon: ICONS.orbits,
    group: "bodies",
  },
  {
    keys: ["ShowPlanets"],
    labelKey: "chart_layer_planets",
    help: "chart_layer_planets_tip",
    icon: ICONS.sunDirection,
    group: "chart",
  },
  {
    keys: ["ShowZodiac"],
    labelKey: "chart_layer_zodiac",
    help: "chart_layer_zodiac_tip",
    icon: ICONS.orbits,
    group: "chart",
  },
  {
    keys: ["ShowCatalogStars"],
    labelKey: "chart_layer_catalog",
    help: "chart_layer_catalog_tip",
    icon: ICONS.stars,
    group: "chart",
  },
];

/** Grados con un decimal y hemisferio. */
function degreesText(value: number, positive: string, negative: string): string {
  const sign = value < 0 ? negative : positive;
  return `${Math.abs(value).toFixed(1)}°${sign}`;
}


export interface Hud {
  refresh(): void;
  /** Texto del objetivo apuntado por el láser (null si no apunta a nada). */
  setAim(info: AimInfo | null): void;
  topBar: HTMLElement;
  footer: HTMLElement;
  /** Leyenda de Sol, Luna, observador y héroe: ahí se monta la carta. */
  readout: HTMLElement;
  /** Menú que despliega «Parámetros». */
  params: HTMLElement;
}

export interface HudOptions {
  player?: DemoPlayer;
  i18n: I18n;
  preferences: Preferences;
  /** Nombre de la carta abierta, para enseñarla en la lectura. */
  chartName?: () => string;
  demoText?: (key: string) => string;
  laserOn?: () => boolean;
  shareLink?: () => string;
  onOpenChart?: () => void;
  chartOpen?: () => boolean;
  onOpenTutorial?: () => void;
  /** Zoom con los botones +/−: telescopio a pie u orbital según el modo. */
  onZoom?: (factor: number) => void;
  /** Focal equivalente (mm, 35 mm) de la vista actual, para el indicador de zoom. */
  onDrop?: (x: number, y: number) => void;
}

const TIP_MS = 6000;

export function createHud(root: HTMLElement, state: SimState, options: HudOptions): Hud {
  root.innerHTML = "";
  const { i18n } = options;
  const t = (key: string) => i18n.t(`web.${key}`);
  const bindLabel: BindLabel = (b, text, help) => rotularCon(i18n, b, text, help);

  // --- barra superior: izquierda (hueco) · centro (marca + demos) · derecha ---
  const topBar = document.createElement("header");
  topBar.className = "topbar";

  const leftSide = document.createElement("div");
  leftSide.className = "topbar-side";

  const middle = document.createElement("div");
  middle.className = "topbar-center";
  const brand = document.createElement("span");
  brand.className = "brand";
  brand.textContent = "Earth Sim";
  const divider = document.createElement("span");
  divider.className = "divider";
  middle.append(brand, divider);

  const demos = document.createElement("nav");
  demos.className = "demos";
  demos.setAttribute("aria-label", "Demos");
  const demoButtons: HTMLButtonElement[] = [];
  if (options.player) {
    const player = options.player;
    player.names.forEach((label, index) => {
      const b = button(label, `Demo ${label}`);
      b.addEventListener("click", () => {
        if (player.isPlaying && player.index === index) player.stop();
        else player.start(index);
      });
      demoButtons.push(b);
      demos.append(b);
    });
  }
  // Las demos caben en un menú: la barra queda para la herramienta.
  const demosButton = button("☰", "Demos");
  demosButton.className = "demos-button";
  const demosMenu = createMenu(demosButton);
  demosMenu.box.classList.add("demos-menu");
  demosMenu.panel.append(demos);
  demos.addEventListener("click", demosMenu.close);
  middle.append(demosMenu.box);

  const rightSide = document.createElement("div");
  rightSide.className = "topbar-side right";

  topBar.append(leftSide, middle, rightSide);

  // --- leyenda (sol, luna, observador y, a pie, el héroe) ---
  const readout = document.createElement("div");
  readout.className = "readout";
  readout.setAttribute("role", "region");
  i18n.paint(() => readout.setAttribute("aria-label", t("legend")));

  const legendHead = document.createElement("div");
  legendHead.className = "legend-head";
  const legendTitle = document.createElement("span");
  legendTitle.className = "legend-kicker";
  i18n.paint(() => (legendTitle.textContent = t("legend")));
  const legendState = document.createElement("span");
  legendState.className = "legend-state";
  legendState.hidden = true;
  legendHead.append(legendTitle, legendState);

  /** Fila de la leyenda: icono, rótulo y valor. Se oculta sola si falta el valor. */
  const legendBody = document.createElement("div");
  legendBody.className = "legend-body";
  const legendRow = (className: string, glyph: string, labelKey: string) => {
    const row = document.createElement("div");
    row.className = `legend-row ${className}`;
    const mark = document.createElement("span");
    mark.className = "legend-ic";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = glyph;
    const label = document.createElement("span");
    label.className = "legend-key";
    i18n.paint(() => (label.textContent = t(labelKey)));
    const value = document.createElement("span");
    value.className = "legend-value";
    row.append(mark, label, value);
    legendBody.append(row);
    return { row, value };
  };

  const sunReadout = legendRow("sun", "☀", "layer_sun").value;
  const moonReadout = legendRow("moon", "☾", "layer_moon").value;
  const flatReadout = legendRow("flat", "◉", "flat_sight").value;
  const placeReadout = legendRow("place", "◎", "observer").value;
  const noonReadout = legendRow("noon", "◷", "solar_noon").value;
  const horizonReadout = legendRow("horizon", "∞", "hz_title").value;
  horizonReadout.hidden = true;

  const star = String.fromCodePoint(0x2726);
  const heroRow = legendRow("hero", star, "hero_name");
  const heroModeReadout = heroRow.value;
  heroModeReadout.hidden = true;
  const altitudeReadout = legendRow("altitude", "▲", "altitude").value;
  altitudeReadout.hidden = true;
  const aimReadout = legendRow("laser", "◈", "laser").value;
  aimReadout.hidden = true;

  // Qué modelo y qué proyección es la geometría elegida.
  const worldNote = document.createElement("p");
  worldNote.className = "legend-note world-note";

  const rangeReadout = document.createElement("span");
  rangeReadout.className = "legend-note range-note";
  rangeReadout.hidden = true;
  const legendHint = document.createElement("p");
  legendHint.className = "legend-hint";
  legendHint.hidden = true;

  // Eclipses: botón para saltar al siguiente y una píldora que dice cuál se ve.
  // Todo dentro de la leyenda, nunca suelto bajo la línea de tiempo.
  const eclipsePills = document.createElement("div");
  eclipsePills.className = "legend-pills";
  const eclipseButton = button("", "");
  eclipseButton.className = "eclipse-next";
  const eclipsePill = document.createElement("span");
  eclipsePill.className = "pill eclipse-pill";
  eclipsePill.hidden = true;
  eclipsePills.append(eclipseButton, eclipsePill);
  let eclipse: Eclipse | null = null;
  eclipseButton.addEventListener("click", () => {
    eclipse = nextEclipse(state.DateTime);
    if (!eclipse) return;
    state.DateTime = eclipse.time;
    state.update();
  });
  let aim: AimInfo | null = null;
  const paintAim = () => {
    const visible = state.WalkMode && aim !== null;
    aimReadout.hidden = !visible;
    if (!aim) return;
    const distance = formatDistance(aim.distance, options.preferences.units);
    aimReadout.textContent =
      aim.kind === "ground"
          ? t("aim_ground").replace("%s", distance)
          : t("aim_sky");
  };
  legendBody.append(rangeReadout, legendHint, eclipsePills, worldNote);

  const chartReadout = button();
  chartReadout.className = "chart-chip";
  bindLabel(chartReadout, null, "chart_tip");
  chartReadout.addEventListener("click", () => options.onOpenChart?.());

  // En pantallas pequeñas la leyenda se pliega en un botón «i» hasta que se pide.
  const readoutToggle = button("", "");
  readoutToggle.className = "readout-toggle";
  const openReadout = (open: boolean) => {
    readout.classList.toggle("open", open);
    readoutToggle.textContent = open ? "✕" : "i";
    readoutToggle.setAttribute("aria-expanded", String(open));
  };
  openReadout(false);
  readoutToggle.addEventListener("click", (ev) => {
    ev.stopPropagation();
    openReadout(!readout.classList.contains("open"));
  });
  readout.addEventListener("click", () => openReadout(true));
  i18n.paint(() => readoutToggle.setAttribute("aria-label", i18n.t("web.details")));
  readout.append(readoutToggle, legendHead, legendBody);
  // La carta natal vive en la barra superior; su hoja sigue abriéndose en la leyenda.
  rightSide.prepend(chartReadout);

  // --- pie: línea de tiempo y grupos ---
  const footer = document.createElement("footer");
  footer.className = "footer";

  const timelineBar = createTimeline(state, i18n, () => paintDemos());
  const dateBar = createDateBar(state, i18n, timelineBar.playButton);
  rightSide.append(dateBar.box);

  // --- dock: capas · forma · modos · más ---
  const dock = document.createElement("nav");
  dock.className = "dock";
  i18n.paint(() => dock.setAttribute("aria-label", t("group_app")));

  const layersButton = dockButton(ICONS.layers, "group_layers", "layers_tip", bindLabel);
  const layersMenu = createMenu(layersButton);
  const layerButtons: HTMLButtonElement[] = [];
  const menuSections = {
    layers: menuSection("group_layers", bindLabel),
    bodies: menuSection("group_bodies", bindLabel),
    chart: menuSection("group_chart", bindLabel),
  };
  layersMenu.panel.append(menuSections.layers, menuSections.bodies, menuSections.chart);
  for (const layer of LAYERS) {
    const b = button("", "");
    b.className = "switch";
    i18n.paint(() => {
      b.textContent = `${layer.icon} ${t(layer.labelKey)}`;
      b.title = t(layer.help);
    });
    b.addEventListener("click", () => {
      const allOn = layer.keys.every((key) => Boolean(state[key]));
      for (const key of layer.keys) (state[key] as unknown as boolean) = !allOn;
      state.update();
    });
    layerButtons.push(b);
    menuSections[layer.group].append(b);
  }

  // Una sola pieza para las tres geometrías: el botón dice la actual.
  const shapeButton = dockButton(ICONS.sphere, "geometry", "shape_tip", bindLabel);
  shapeButton.classList.add("geometry");
  const shapeMenu = createMenu(shapeButton);
  const shapeButtons = SHAPES.map((forma) => {
    const b = dockButton(shapeIcon(forma), `shape_${forma}`, `shape_${forma}`, bindLabel);
    b.addEventListener("click", () => {
      setShape(forma);
      shapeMenu.close();
    });
    shapeMenu.panel.append(b);
    return b;
  });

  const zoomOutButton = button("−", "");
  bindLabel(zoomOutButton, null, "zoom_out");
  const zoomInButton = button("+", "");
  bindLabel(zoomInButton, null, "zoom_in");
  const changeZoom = (factor: number) => {
    if (options.onZoom) options.onZoom(factor);
    else {
      state.Zoom *= factor;
      state.update();
    }
  };
  zoomOutButton.addEventListener("click", () => changeZoom(1 / 1.25));
  zoomInButton.addEventListener("click", () => changeZoom(1.25));
  const floatingZoom = document.createElement("div");
  floatingZoom.className = "floating-zoom";
  // Entrar/salir de Explorar: icono de superhéroe o de puerta; en escritorio
  // es un atajo de teclado (E), en móvil un botón de solo icono.
  const walkButton = button("", "");
  walkButton.className = "street-view";
  walkButton.innerHTML = `<span class="ic">${WALKER_SVG}</span><kbd class="key"></kbd>`;
  // Una sola línea, «−» Explorar «+»: sin brújula ni botones de prismáticos.
  floatingZoom.append(zoomOutButton, walkButton, zoomInButton);

  const paramsButton = dockButton("⚙", "params", "params_tip", bindLabel);
  const paramsMenu = createMenu(paramsButton);
  paramsMenu.panel.classList.add("params");

  const shortcutsButton = dockButton("⌨", "shortcuts_short", "shortcuts", bindLabel);
  const shortcutsMenu = createMenu(shortcutsButton);
  shortcutsMenu.box.classList.add("keyboard-help");
  shortcutsMenu.panel.classList.add("settings");
  createShortcutList(shortcutsMenu.panel, i18n);

  const moreButton = dockButton("⋯", "more", "more_tip", bindLabel);
  const moreMenu = createMenu(moreButton);
  moreMenu.panel.classList.add("settings");
  createSettingsMenu(moreMenu.panel, {
    i18n,
    preferences: options.preferences,
    onOpenTutorial: () => options.onOpenTutorial?.(),
    close: moreMenu.close,
  });
  createInstallEntry(moreMenu.panel, i18n);
  const share = options.shareLink;
  if (share) {
    const copy = button("", "");
    copy.className = "copy-link";
    let copied = false;
    const label = () => (copy.textContent = `🔗 ${t(copied ? "link_copied" : "copy_link")}`);
    i18n.paint(label);
    copy.addEventListener("click", () => {
      const link = share();
      // Sin portapapeles (http o permiso denegado) se enseña para copiarlo a mano.
      Promise.resolve(navigator.clipboard?.writeText(link) ?? Promise.reject(new Error("sin portapapeles"))).then(
        () => {
          copied = true;
          label();
          window.setTimeout(() => {
            copied = false;
            label();
          }, 2000);
        },
        () => window.prompt(t("copy_link"), link),
      );
    });
    moreMenu.panel.append(copy);
  }

  dock.append(layersMenu.box, shapeMenu.box, paramsMenu.box, shortcutsMenu.box, moreMenu.box);

  const description = document.createElement("p");
  description.className = "description";
  description.hidden = true;

  // Cambio de vista como en los mapas: la miniatura enseña la otra.
  const styleButton = button("", "");
  styleButton.className = "map-style";
  const styleName = document.createElement("span");
  styleButton.append(styleName);
  styleButton.addEventListener("click", () => {
    state.MapStyle = state.MapStyle === "real" ? "carto" : "real";
    state.update();
  });

  // El zoom va colgado del pie: así nunca lo pisa, mida lo que mida.
  footer.append(styleButton, floatingZoom, timelineBar.box, description);
  // El dock vive dentro de la barra superior: el mapa queda despejado.
  middle.append(dock);
  const top = document.createElement("div");
  top.className = "chrome-top";
  top.append(topBar);
  root.append(top, readout, footer);

  // A pie con ratón: qué hace cada botón (unos segundos) y si el láser está encendido.
  const walkTip = document.createElement("p");
  walkTip.className = "walk-tip";
  walkTip.setAttribute("role", "status");
  walkTip.hidden = true;
  root.append(walkTip);
  let tipUntil = 0;
  let walked = false;
  const paintTip = () => {
    if (state.WalkMode && !walked) {
      tipUntil = performance.now() + TIP_MS;
      window.setTimeout(paintTip, TIP_MS + 50);
    }
    walked = state.WalkMode;
    const laser = options.laserOn?.() === true;
    const intro = performance.now() < tipUntil;
    walkTip.hidden = !state.WalkMode || !(laser || intro) || window.matchMedia("(pointer: coarse)").matches;
    walkTip.classList.toggle("on", laser);
    walkTip.textContent = t(laser ? "laser_on" : "mouse_tip");
  };

  // --- acciones ---
  // Un toque entra o sale; arrastrarlo al mapa suelta allí al personaje.
  let dragFrom: { x: number; y: number } | null = null;
  let dropped = false;
  const moved = (ev: PointerEvent) => dragFrom !== null && Math.hypot(ev.clientX - dragFrom.x, ev.clientY - dragFrom.y) > 12;
  walkButton.addEventListener("pointerdown", (ev) => {
    dropped = false;
    if (state.WalkMode) return;
    dragFrom = { x: ev.clientX, y: ev.clientY };
    walkButton.setPointerCapture(ev.pointerId);
  });
  // El muñeco sigue al puntero mientras se arrastra.
  const ghost = document.createElement("div");
  ghost.className = "walker-ghost";
  ghost.innerHTML = WALKER_SVG;
  ghost.hidden = true;
  root.append(ghost);
  const endDrag = () => {
    dragFrom = null;
    ghost.hidden = true;
    document.body.classList.remove("dropping");
  };
  walkButton.addEventListener("pointermove", (ev) => {
    const dragging = moved(ev);
    ghost.hidden = !dragging;
    ghost.style.translate = `${ev.clientX}px ${ev.clientY}px`;
    document.body.classList.toggle("dropping", dragging);
  });
  walkButton.addEventListener("pointerup", (ev) => {
    if (moved(ev)) {
      dropped = true;
      options.onDrop?.(ev.clientX, ev.clientY);
    }
    endDrag();
  });
  walkButton.addEventListener("pointercancel", endDrag);
  walkButton.addEventListener("click", () => {
    if (dropped) return;
    if (state.WalkMode) state.leaveExplore();
    else state.explore();
  });
  const paintDemos = () => {
    for (const b of demoButtons) b.classList.toggle("dimmed", timelineBar.playing());
  };

  const setShape = (shape: (typeof SHAPES)[number]) => {
    state.WorldShape = shape;
    // A pie se sigue en el mismo sitio y mirando igual; solo cambia el suelo.
    if (state.ShowUtc && !state.WalkMode) state.faceDial();
    else state.update();
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
    // G: la siguiente geometría, en órbita y a pie.
    if (ev.code === "KeyG" && !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      setShape(SHAPES[(SHAPES.indexOf(state.WorldShape) + 1) % SHAPES.length]!);
      return;
    }
    if (ev.code === "Space" && !state.WalkMode && !(ev.target instanceof HTMLButtonElement)) {
      ev.preventDefault();
      timelineBar.toggle();
    } else if (state.WalkMode) {
      // A pie las flechas andan: no mueven la fecha.
      return;
    } else if (ev.code === "Period") {
      state.advance(ev.shiftKey ? 1 / 24 : 1);
    } else if (ev.code === "Comma") {
      state.advance(ev.shiftKey ? -1 / 24 : -1);
    }
  };
  window.addEventListener("keydown", onKey);

  const refresh = () => {
    const d = state.derived;
    const sunDirection = d.SunAnglesGlobe as { azimuth: number; elevation: number };
    const moonValue = d.MoonAnglesGlobe as { azimuth: number; elevation: number };
    const litFraction = illumination(
      d.MoonCelestCoord as unknown as [number, number, number],
      d.SunCelestCoord as unknown as [number, number, number],
    );

    const p = toParts(state.DateTime);
    dateBar.refresh();

    timelineBar.refresh();

    worldNote.textContent = t(`world_${state.WorldShape}`);
    SHAPES.forEach((forma, i) => shapeButtons[i]?.setAttribute("aria-pressed", String(state.WorldShape === forma)));
    const shapeText = shapeButton.querySelector(".txt");
    // En estrecho se esconde el rótulo y queda el nombre de la forma.
    const [before = ""] = t("geometry").split("%s");
    const prefix = document.createElement("span");
    prefix.className = "prefix";
    prefix.textContent = before;
    shapeText?.replaceChildren(prefix, `${t(`shape_${state.WorldShape}_short`)} ▾`);
    const shapeIconSpan = shapeButton.querySelector(".ic");
    if (shapeIconSpan) shapeIconSpan.textContent = shapeIcon(state.WorldShape);
    // Indicador de zoom en milímetros (focal equivalente de 35 mm).
    const other = state.MapStyle === "real" ? "carto" : "real";
    document.body.classList.toggle("walking", state.WalkMode);
    styleButton.hidden = state.WalkMode;
    styleButton.dataset.style = other;
    styleButton.style.backgroundImage = other === "real" ? 'url("terrain/realistic.jpg")' : "";
    styleName.textContent = t(`style_${other}`);
    styleButton.title = t("map_style_tip");
    paintDemos();
    const chartOpen = options.chartOpen?.() === true;
    chartReadout.setAttribute("aria-expanded", String(chartOpen));
    const chartTitle = state.ChartMode ? (options.chartName?.() ?? t("chart")) : t("chart");
    // En tableta vertical queda solo el símbolo.
    const chartText = document.createElement("span");
    chartText.className = "txt";
    chartText.textContent = ` ${chartTitle} ${chartOpen ? "▴" : "▾"}`;
    chartReadout.replaceChildren("✶", chartText);

    sunReadout.textContent = `${sunDirection.azimuth.toFixed(0)}° az · ${sunDirection.elevation.toFixed(0)}° alt`;
    moonReadout.textContent =
      moonValue.elevation < 0
        ? t("below_horizon")
        : `${moonValue.azimuth.toFixed(0)}° az · ${moonValue.elevation.toFixed(0)}° alt · ${(litFraction * 100).toFixed(0)} % ${t("lit")}`;
    const where = `${degreesText(state.ObserverLat, "N", "S")}, ${degreesText(state.ObserverLong, t("east"), t("west"))}`;
    placeReadout.textContent = state.WalkMode ? where : `${where} · zoom ${state.Zoom.toFixed(1)}×`;
    flatReadout.hidden = state.WorldShape !== "disc" || state.WalkMode;
    if (!flatReadout.hidden) {
      const sight = straightSight(
        d.SunCelestLatLong as { lat: number; lng: number },
        d.EarthRotAngle,
        state.ObserverLat,
        state.ObserverLong,
        state.DomeSize,
        state.DomeHeight,
      );
      flatReadout.textContent = `${sight.azimuth.toFixed(0)}° az · ${sight.elevation.toFixed(0)}° alt`;
    }
    const noon = clockSeconds(greenwichNoon(state.DateTime) + 0.5 / 86400);
    noonReadout.textContent = `${noon} UTC`;
    rangeReadout.hidden = p.year >= YEARS.first && p.year <= YEARS.last;
    rangeReadout.textContent = t("unverified");
    noonReadout.hidden = eclipsePills.hidden = state.WalkMode;
    // Tras saltar a un eclipse, una píldora dice cuál es el que se está viendo.
    const here = eclipse && Math.abs(state.DateTime - eclipse.time) < 1 / 24 ? eclipse : null;
    eclipseButton.textContent = `${t("next_eclipse")} ▸`;
    eclipsePill.hidden = !here;
    eclipsePill.textContent = here ? t(`eclipse_${here.kind}`) : "";
    // En primera persona las cifras son las del panel, con su refracción.
    horizonReadout.hidden = !state.WalkMode || state.HorizonMode;
    if (state.WalkMode) {
      const h = horizonAt(state.WalkAltitude, state.Refraction, state.Pressure, state.Temperature);
      horizonReadout.textContent =
        state.WorldShape !== "sphere"
          ? t("horizon_flat").replace(
              "%s",
              formatDistance(
                shapeView(
                  { shape: state.WorldShape, lat: state.ObserverLat, lng: state.ObserverLong, heading: state.WalkHeading },
                  state.WalkAltitude,
                  0,
                ).distance,
                options.preferences.units,
              ),
            )
          : t("horizon_line")
              .replace("%s", formatDistance(h.distance, options.preferences.units))
              .replace("%s", h.geometric.toFixed(3))
              .replace("%s", h.refracted.toFixed(3));
    }
    // El héroe en la leyenda: en el suelo (2D), saltando o en vuelo libre (3D).
    const flying = state.WalkMode && state.HeroPhase === "fly";
    const jumping = state.WalkMode && state.HeroPhase === "jump";
    const modeKey = flying ? "hero_mode_air" : jumping ? "hero_mode_jump" : "hero_mode_ground";
    document.body.classList.toggle("flying", flying);
    document.body.classList.toggle("jumping", jumping);
    heroModeReadout.hidden = !state.WalkMode;
    heroModeReadout.textContent = state.WalkMode ? t(modeKey) : "";
    altitudeReadout.hidden = !state.WalkMode;
    altitudeReadout.textContent = state.WalkMode ? formatHeight(state.WalkAltitude, options.preferences.units) : "";
    legendState.hidden = !state.WalkMode;
    legendState.textContent = t(modeKey);
    legendState.classList.toggle("air", flying);
    // A pie los atajos se consultan en «Atajos».
    legendHint.hidden = true;
    legendHint.textContent = t(window.matchMedia("(pointer: coarse)").matches ? "walk_hint_touch" : "walk_hint");
    paintAim();
    menuSections.chart.hidden = !state.ChartMode || state.WalkMode;
    // A pie solo Sol y Luna cambian algo: el resto es de la escena orbital.
    menuSections.layers.hidden = state.WalkMode;

    // El icono de entrar (superhéroe) y el de salir (puerta); la tecla E va en su <kbd>.
    const walkIcon = walkButton.querySelector(".ic");
    if (walkIcon) walkIcon.innerHTML = icon(state.WalkMode ? "exit" : "hero");
    const walkKey = walkButton.querySelector<HTMLElement>(".key");
    if (walkKey) {
      walkKey.textContent = t("explore");
      walkKey.hidden = state.WalkMode;
    }
    walkButton.title = t(state.WalkMode ? "leave_tip" : "explore_tip");
    walkButton.setAttribute("aria-label", t(state.WalkMode ? "leave" : "explore"));
    walkButton.setAttribute("aria-pressed", String(state.WalkMode));

    const player = options.player;
    for (let i = 0; i < demoButtons.length; i += 1) {
      demoButtons[i]?.setAttribute("aria-pressed", String(player?.isPlaying === true && player.index === i));
    }
    const demoText = String((state as unknown as Record<string, unknown>).Description ?? "");
    const translated = demoText ? (options.demoText?.(demoText) ?? demoText) : "";
    description.textContent = translated;
    description.hidden = translated === "";

    LAYERS.forEach((layer, i) => {
      const b = layerButtons[i];
      if (!b) return;
      b.setAttribute("aria-pressed", String(layer.keys.every((key) => Boolean(state[key]))));
      b.hidden = state.WalkMode && !(layer.keys[0] === "ShowSun" || layer.keys[0] === "ShowMoon");
    });
  };

  state.on(refresh);
  state.on(paintTip);
  i18n.paint(() => {
    refresh();
    paintTip();
    paintAim();
  });

  return {
    refresh,
    setAim(info) {
      aim = info;
      paintAim();
    },
    topBar: top,
    footer,
    readout,
    params: paramsMenu.panel,
  };
}

/** `HH:MM:SS` UTC de un instante en días de simulación. */
function clockSeconds(days: number): string {
  return new Date((days - Math.floor(days)) * 86_400_000).toISOString().slice(11, 19);
}

type BindLabel = (b: HTMLElement, text: string | null, help?: string) => void;

/** Botón del dock: icono y texto aparte, para quedarse en icono en estrecho. */
function dockButton(icon: string, text: string, help: string, bindLabel: BindLabel): HTMLButtonElement {
  const b = button("", "");
  const iconSpan = document.createElement("span");
  iconSpan.className = "ic";
  iconSpan.setAttribute("aria-hidden", "true");
  iconSpan.textContent = icon;
  const textSpan = document.createElement("span");
  textSpan.className = "txt";
  bindLabel(textSpan, text);
  bindLabel(b, null, help);
  b.append(iconSpan, textSpan);
  return b;
}

/** Menú emergente sobre su botón: se cierra con Esc o pulsando fuera. */
function createMenu(trigger: HTMLButtonElement): { box: HTMLElement; panel: HTMLElement; close(): void } {
  const box = document.createElement("div");
  box.className = "menu";
  const panel = document.createElement("div");
  panel.className = "menu-panel";
  panel.hidden = true;
  const openSheet = (isOpen: boolean) => {
    panel.hidden = !isOpen;
    trigger.setAttribute("aria-expanded", String(isOpen));
  };
  openSheet(false);
  trigger.addEventListener("click", (ev) => {
    openSheet(panel.hidden === true);
    // Con teclado (clic sin ratón) el foco entra en el menú.
    if (!panel.hidden && ev.detail === 0) panel.querySelector("button")?.focus();
  });
  document.addEventListener("pointerdown", (ev) => {
    // En el menú del móvil los submenús van en línea: cerrarlos aquí movería lo que se va a pulsar.
    if (!box.contains(ev.target as Node) && !box.closest(".compact-menu")) openSheet(false);
  });
  box.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || panel.hidden) return;
    ev.stopPropagation();
    openSheet(false);
    trigger.focus();
  });
  box.append(trigger, panel);
  return { box, panel, close: () => openSheet(false) };
}

/** Bloque de un menú con su rúbrica. */
function menuSection(label: string, bindLabel: BindLabel): HTMLElement {
  const section = document.createElement("section");
  const title = document.createElement("h3");
  title.className = "caption";
  bindLabel(title, label);
  section.append(title);
  return section;
}

function shapeIcon(forma: Shape): string {
  return forma === "rect" ? ICONS.rectangle : forma === "sphere" ? ICONS.sphere : ICONS.disc;
}

/** Fracción iluminada de la luna a partir de las direcciones celestes. */
function illumination(moonValue: [number, number, number], sunDirection: [number, number, number]): number {
  const norm = (v: [number, number, number]) => Math.hypot(v[0], v[1], v[2]) || 1;
  const dotProduct = (moonValue[0] * sunDirection[0] + moonValue[1] * sunDirection[1] + moonValue[2] * sunDirection[2]) / (norm(moonValue) * norm(sunDirection));
  return Math.min(Math.max((1 - dotProduct) / 2, 0), 1);
}

