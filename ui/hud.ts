/**
 * hud.ts — la interfaz, con la disposición de Godot.
 *
 * Arriba: marca, pestañas de demo y reloj. Abajo: la barra de tiempo
 * (`timeline-bar.ts`) y un dock con las capas, la geometría de la Tierra,
 * «Parámetros» y «Más» (`settings.ts`). Sobre el mapa, el muñeco de Street View,
 * los prismáticos, la brújula y el zoom. La carta va en la tarjeta de datos.
 */

import { createDateBar } from "./date-bar";
import { straightSight } from "../core/flat-sight";
import { greenwichNoon, nextEclipse, YEARS, type Eclipse } from "../core/solar";
import { createInstallEntry } from "./install";
import { toParts } from "../core/dates";
import { SHAPES, type Shape } from "../core/world-geometry";
import { horizonData } from "../core/physics";
import { shapeView } from "../core/shape-horizon";
import { WALK_FOV } from "../core/walker";
import { FOCAL_FRAME_MM, FOCAL_BINOCULARS_MM } from "../core/horizon-view";
import type { SimState } from "../sim/state";
import type { DemoPlayer } from "../sim/demo-player";
import { formatDistance, formatHeight } from "../core/units";
import { createSettingsMenu } from "./settings";
import { northAngle } from "../core/camera";
import { moveMode } from "../core/flight";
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
const WALKER_SVG = icon("superman");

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
  onCompare?(): void;
  player?: DemoPlayer;
  i18n: I18n;
  preferences: Preferences;
  /** Nombre de la carta abierta, para enseñarla en la lectura. */
  chartName?: () => string;
  demoText?: (key: string) => string;
  onOpenChart?: () => void;
  chartOpen?: () => boolean;
  onOpenTutorial?: () => void;
  /** Zoom con los botones +/−: telescopio a pie u orbital según el modo. */
  onZoom?: (factor: number) => void;
  onNorthUp?: () => void;
  onDrop?: (x: number, y: number) => void;
}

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
  middle.append(demos);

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

  const rangeReadout = document.createElement("span");
  rangeReadout.className = "legend-note range-note";
  rangeReadout.hidden = true;
  const legendHint = document.createElement("p");
  legendHint.className = "legend-hint";
  legendHint.hidden = true;

  const eclipseButton = button("", "");
  eclipseButton.className = "eclipse-next";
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
      aim.kind === "target"
        ? t("aim_target").replace("%d", String((aim.target ?? 0) + 1)).replace("%s", distance)
        : aim.kind === "ground"
          ? t("aim_ground").replace("%s", distance)
          : t("aim_sky");
    aimReadout.classList.toggle("aim-lock", aim.kind === "target");
  };
  legendBody.append(rangeReadout, legendHint, eclipseButton);

  const chartReadout = button();
  chartReadout.className = "chart-chip";
  bindLabel(chartReadout, null, "chart_tip");
  chartReadout.addEventListener("click", () => options.onOpenChart?.());

  // En pantallas pequeñas la leyenda se pliega en una línea hasta que se pide.
  const readoutToggle = button("", "");
  readoutToggle.className = "readout-toggle";
  const openReadout = (open: boolean) => {
    readout.classList.toggle("open", open);
    readoutToggle.textContent = open ? "▴" : "▾";
    readoutToggle.setAttribute("aria-expanded", String(open));
  };
  openReadout(false);
  readoutToggle.addEventListener("click", (ev) => {
    ev.stopPropagation();
    openReadout(!readout.classList.contains("open"));
  });
  readout.addEventListener("click", () => openReadout(true));
  i18n.paint(() => readoutToggle.setAttribute("aria-label", i18n.t("web.details")));
  readout.append(readoutToggle, legendHead, legendBody, chartReadout);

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
      state.WorldShape = forma;
      // A pie se sigue en el mismo sitio y mirando igual; solo cambia el suelo.
      if (state.ShowUtc && !state.WalkMode) state.faceDial();
      else state.update();
      shapeMenu.close();
    });
    shapeMenu.panel.append(b);
    return b;
  });

  const zoomOutButton = button("−", "");
  bindLabel(zoomOutButton, null, "zoom_out");
  const zoomInButton = button("+", "");
  bindLabel(zoomInButton, null, "zoom_in");
  const zoomValue = document.createElement("span");
  zoomValue.className = "zoom-value";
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
  // La aguja señala el norte; tocarla lo pone arriba.
  const compass = button("", "");
  compass.className = "compass";
  const needle = document.createElement("span");
  needle.textContent = "▲";
  compass.append(needle);
  compass.addEventListener("click", () => {
    if (!state.WalkMode) return options.onNorthUp?.();
    state.WalkHeading = 0;
    state.update();
  });
  bindLabel(compass, null, "compass_tip");
  const walkButton = button("", "");
  walkButton.className = "street-view";
  walkButton.innerHTML = `<span class="ic">${WALKER_SVG}</span><span class="txt"></span>`;
  const horizonButton = button("∞", "");
  horizonButton.className = "binoculars-toggle";
  bindLabel(horizonButton, null, "horizon_mode_tip");
  floatingZoom.append(walkButton, horizonButton, compass, zoomOutButton, zoomValue, zoomInButton);

  const lookingThrough = () => state.WalkMode && state.HorizonMode && state.FocalMm >= FOCAL_FRAME_MM;
  horizonButton.addEventListener("click", () => {
    if (lookingThrough()) {
      state.HorizonMode = false;
      state.WalkFov = WALK_FOV;
      state.WalkPitch = 0;
    } else {
      // Desde el mapa se entra a pie en el sitio del observador.
      if (!state.WalkMode) state.explore();
      // Se mira donde ya miraba el personaje, a la altura del horizonte.
      state.HorizonMode = true;
      state.FocalMm = FOCAL_BINOCULARS_MM;
      // En los planos el horizonte está a la altura del ojo.
    state.WalkPitch =
      state.WorldShape === "sphere" ? -horizonData(state.Pressure, state.Temperature, state.WalkAltitude).refracted : 0;
    }
    state.update();
  });
  const paramsButton = dockButton("⚙", "params", "params_tip", bindLabel);
  const paramsMenu = createMenu(paramsButton);
  paramsMenu.panel.classList.add("params");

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

  const compareButton = dockButton("⇆", "compare", "compare_tip", bindLabel);
  compareButton.addEventListener("click", () => {
    shapeMenu.close();
    options.onCompare?.();
  });
  shapeMenu.panel.append(compareButton);

  dock.append(layersMenu.box, shapeMenu.box, paramsMenu.box, moreMenu.box);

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
  footer.append(styleButton, floatingZoom, timelineBar.box, description, dock);
  root.append(topBar, readout, footer);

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

  const onKey = (ev: KeyboardEvent) => {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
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

    SHAPES.forEach((forma, i) => shapeButtons[i]?.setAttribute("aria-pressed", String(state.WorldShape === forma)));
    const shapeText = shapeButton.querySelector(".txt");
    // En estrecho se esconde el rótulo y queda el nombre de la forma.
    const [before = ""] = t("geometry").split("%s");
    const prefix = document.createElement("span");
    prefix.className = "prefix";
    prefix.textContent = before;
    shapeText?.replaceChildren(prefix, `${t(`shape_${state.WorldShape}`)} ▾`);
    const shapeIconSpan = shapeButton.querySelector(".ic");
    if (shapeIconSpan) shapeIconSpan.textContent = shapeIcon(state.WorldShape);
    const north = state.WalkMode
      ? -state.WalkHeading
      : state.WorldShape === "sphere"
        ? state.ViewTwist
        : northAngle(state.WorldShape, state.CameraDirection, state.ViewX, state.ViewZ);
    needle.style.transform = `rotate(${north.toFixed(1)}deg)`;
    compass.setAttribute("aria-label", i18n.t("web.compass_tip"));
    zoomValue.textContent = state.HorizonMode
      ? `${Math.round(state.FocalMm)} mm`
      : `${(state.WalkMode ? WALK_FOV / state.WalkFov : state.Zoom).toFixed(1)}×`;
    const other = state.MapStyle === "real" ? "carto" : "real";
    document.body.classList.toggle("walking", state.WalkMode);
    styleButton.hidden = state.WalkMode;
    styleButton.dataset.style = other;
    styleButton.style.backgroundImage = other === "real" ? 'url("terrain/realistic.jpg")' : "";
    styleName.textContent = t(`style_${other}`);
    styleButton.title = t("map_style_tip");
    horizonButton.setAttribute("aria-pressed", String(lookingThrough()));
    horizonButton.setAttribute("aria-label", t("horizon_mode"));
    paintDemos();
    const chartOpen = options.chartOpen?.() === true;
    chartReadout.setAttribute("aria-expanded", String(chartOpen));
    const chartTitle = state.ChartMode ? (options.chartName?.() ?? t("chart")) : t("chart");
    chartReadout.textContent = `✶ ${chartTitle} ${chartOpen ? "▴" : "▾"}`;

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
    noonReadout.hidden = eclipseButton.hidden = state.WalkMode;
    // Tras saltar a un eclipse, el botón dice cuál es el que se está viendo.
    const here = eclipse && Math.abs(state.DateTime - eclipse.time) < 1 / 24 ? eclipse : null;
    eclipseButton.textContent = here ? `${t(`eclipse_${here.kind}`)} · ${t("next_eclipse")} ▸` : `${t("next_eclipse")} ▸`;
    // En primera persona las cifras son las del panel, con su refracción.
    horizonReadout.hidden = !state.WalkMode || state.HorizonMode;
    if (state.WalkMode) {
      const h = horizonData(state.Pressure, state.Temperature, state.WalkAltitude);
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
    // El héroe en la leyenda: en el suelo (2D) o en vuelo libre (3D).
    const flying = state.WalkMode && moveMode(state.WalkAltitude) === "air";
    document.body.classList.toggle("flying", flying);
    heroModeReadout.hidden = !state.WalkMode;
    heroModeReadout.textContent = state.WalkMode ? t(flying ? "hero_mode_air" : "hero_mode_ground") : "";
    altitudeReadout.hidden = !state.WalkMode;
    altitudeReadout.textContent = state.WalkMode ? formatHeight(state.WalkAltitude, options.preferences.units) : "";
    legendState.hidden = !state.WalkMode;
    legendState.textContent = t(flying ? "hero_mode_air" : "hero_mode_ground");
    legendState.classList.toggle("air", flying);
    legendHint.hidden = !state.WalkMode;
    legendHint.textContent = t(window.matchMedia("(pointer: coarse)").matches ? "walk_hint_touch" : "walk_hint");
    paintAim();
    menuSections.chart.hidden = !state.ChartMode || state.WalkMode;
    // A pie solo Sol y Luna cambian algo: el resto es de la escena orbital.
    menuSections.layers.hidden = state.WalkMode;

    // El icono de entrar (superhéroe) y el de salir (puerta) van aparte del texto.
    const labelNode = walkButton.querySelector(".txt");
    if (labelNode) labelNode.textContent = t(state.WalkMode ? "leave" : "explore");
    const walkIcon = walkButton.querySelector(".ic");
    if (walkIcon) walkIcon.innerHTML = icon(state.WalkMode ? "exit" : "superman");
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
  i18n.paint(() => {
    refresh();
    paintAim();
  });

  return {
    refresh,
    setAim(info) {
      aim = info;
      paintAim();
    },
    topBar,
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

