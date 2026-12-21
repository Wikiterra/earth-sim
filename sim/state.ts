/**
 * state.ts — estado único de la simulación.
 *
 * Port de `earth-sim-godot/sim/sim_state.gd` (autoload `Sim`). Quien cambie una
 * propiedad llama a `update()`; `update()` acota, recalcula `derived` y avisa a
 * los suscriptores. Nadie más guarda estado.
 *
 * Los nombres van en PascalCase a propósito: son los de `FeDomeAppMetaData` en
 * la web y los datos de los demos los referencian tal cual, igual que el JSON de
 * "Copiar estado" de Godot.
 */

import { compute, RADIUS_FE, useSky, type Derived } from "../core/astro";
import { REAL_SKY } from "../core/solar";
import {
  ceilingAltitude,
  MIN_ALTITUDE_M,
  PITCH_LIMIT,
  WALK_FOV,
  WALK_FOV_MAX,
  WALK_FOV_MIN,
} from "../core/walker";
import { clampView, viewAt } from "../core/camera";
import { MAP_STYLES, type MapStyle } from "../core/map-paint";
import {
  DEFAULT_VISIBILITY_M,
  FOCAL_FIRST_PERSON_MM,
  FOCAL_MAX_MM,
  FOCAL_MIN_MM,
  REFRACTIONS,
} from "../core/horizon-view";
import type { HeroPhase } from "../core/flight";
import { isShape, wrapLng, type Shape } from "../core/world-geometry";
import type { Chart, FixedStar } from "../core/natal";

/** Propiedades que forman el estado guardable (las mismas que Godot). */
export const SAVABLE = [
  "ObserverLat",
  "ObserverLong",
  "Zoom",
  "CameraDirection",
  "CameraHeight",
  "CameraDistance",
  "ViewX",
  "ViewZ",
  "ViewTilt",
  "ViewTwist",
  "LookYaw",
  "LookPitch",
  "DateTime",
  "DomeSize",
  "DomeHeight",
  "RadiusSphere",
  "WorldShape",
  "ShowFeGrid",
  "ShowShadow",
  "ShowClouds",
  "ShowDomeGrid",
  "ShowSun",
  "ShowMoon",
  "ShowSunTrack",
  "ShowMoonTrack",
  "ShowSphere",
  "ShowSphereRays",
  "ShowStars",
  "ShowDomeRays",
  "ShowManyRays",
  "RayParameter",
  "RayTarget",
  "RaySource",
  "Pressure",
  "Temperature",
  "MapRelief",
  "MapStyle",
  "ShowUtc",
  "WalkMode",
  "WalkHeading",
  "WalkPitch",
  "WalkAltitude",
  "HorizonMode",
  "Refraction",
  "FocalMm",
  "TargetDistance",
  "TargetHeight",
  "Target2Distance",
  "Target2Height",
  "ChartMode",
  "ChartProfileId",
  "ShowPlanets",
  "ShowZodiac",
  "ShowCatalogStars",
] as const;

export type SavableKey = (typeof SAVABLE)[number];

export type SavedState = Record<SavableKey, number | string | boolean>;

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);


// El simulador enseña el Sol y la Luna reales; el modelo queda para los golden.
useSky(REAL_SKY);
export class SimState {
  ObserverLat = 0;
  ObserverLong = 15;
  Zoom = 1.4;
  CameraDirection = 30;
  CameraHeight = 25;
  /** km */
  CameraDistance = 200150;
  /** Punto mirado en los mundos planos (km), inclinación y giro, y vista vuelta. */
  ViewX = 0;
  ViewZ = 0;
  ViewTilt = 0;
  ViewTwist = 0;
  LookYaw = 0;
  LookPitch = 0;
  /** Días desde el 1.1.2017 00:00 UTC. */
  DateTime = 360.5;
  DomeSize = 1;
  /** km */
  DomeHeight = 9000;
  /** km */
  RadiusSphere = 5000;
  WorldShape: Shape = "disc";
  ShowFeGrid = true;
  ShowShadow = true;
  ShowClouds = true;
  ShowDomeGrid = true;
  ShowSun = true;
  ShowMoon = true;
  ShowSunTrack = false;
  ShowMoonTrack = false;
  /** Domo personal. */
  ShowSphere = true;
  ShowSphereRays = true;
  ShowStars = false;
  ShowDomeRays = true;
  ShowManyRays = false;
  RayParameter = 1;
  /** 0 = rayos del observador; ≥ 0.5 = rayos de la Tierra (como Godot). */
  RayTarget = 0;
  /** Fuente de los rayos de la Tierra: 0 = Sol, 1 = Luna, 2 = estrella del observador. */
  RaySource = 0;
  /** mbar */
  Pressure = 1013.25;
  /** K */
  Temperature = 288.15;

  /** Exageración del relieve en el mapa; 0 lo deja liso. */
  MapRelief = 15;
  /** Vista del mapa: realista o cartografía. */
  MapStyle: MapStyle = "real";
  /** Los 24 husos sobre el mapa. */
  ShowUtc = false;

  WalkMode = false;
  WalkHeading = 0;
  WalkPitch = 0;
  /** Altura del ojo sobre el suelo, m (1,7 = de pie). */
  WalkAltitude = 1.7;
  /** Fase del héroe a pie: andando, saltando o volando (no se guarda). */
  HeroPhase: HeroPhase = "walk";
  /** Visibilidad meteorológica del medio (alcance óptico, m): recorta el horizonte óptico. */
  Visibility = DEFAULT_VISIBILITY_M;

  /** Campo vertical de la cámara en tercera persona (no se guarda). */
  WalkFov = WALK_FOV;
  /** Primera persona a pie: suelo curvado del globo, objetivos y prismáticos. */
  HorizonMode = false;
  /** "pt" (presión y temperatura) o un k fijo: "0", "0.13", "0.17". */
  Refraction = "pt";
  /** Focal del telescopio, mm equivalentes. */
  FocalMm = 35;
  /** Objetivos del modo Horizonte, en metros; distancia 0 = sin objetivo. */
  TargetDistance = 12000;
  TargetHeight = 10;
  Target2Distance = 40000;
  Target2Height = 300;

  ChartMode = false;
  ChartProfileId = "";
  ShowPlanets = true;
  ShowZodiac = true;
  ShowCatalogStars = true;
  /** Carta calculada al abrir el modo Carta (no se guarda, como en Godot). */
  chart: Chart | null = null;
  /** Aspecto bajo el puntero en la rueda de la carta, para su arco en 3D. */
  chartHover: { a: string; b: string; kind: string } | null = null;
  /** Catálogo de estrellas fijas cargado al arrancar (para las capas 3D). */
  catalogStars: FixedStar[] = [];

  /** Resultado de `astro.compute` para el estado actual. */
  derived: Derived;

  /** `true` mientras la simulación avanza sola. */
  playing = false;

  private readonly listeners = new Set<() => void>();

  constructor(partial: Partial<SavedState> = {}) {
    this.derived = compute(this.DateTime, this.ObserverLat, this.ObserverLong, this.WorldShape, this.DomeSize, this.DomeHeight, this.RadiusSphere);
    if (Object.keys(partial).length > 0) this.apply(partial);
    else this.update();
  }

  /** Se llama cuando cambia cualquier cosa. Devuelve la función para darse de baja. */
  on(listenerFn: () => void): () => void {
    this.listeners.add(listenerFn);
    return () => this.listeners.delete(listenerFn);
  }

  /** Acota, recalcula `derived` y avisa. */
  update(): void {
    if (!isShape(this.WorldShape)) this.WorldShape = "disc";
    this.ObserverLat = clamp(this.ObserverLat, -90, 90);
    this.ObserverLong = wrapLng(this.ObserverLong);
    // En la esfera se puede orbitar por debajo del ecuador para mirar el polo
    // sur; en disco y rectángulo no, porque se vería el revés del suelo.
    this.CameraHeight = clamp(this.CameraHeight, this.WorldShape === "sphere" ? -89.9 : 0, 89.9);
    this.DomeSize = clamp(this.DomeSize, 1, 5);
    this.DomeHeight = clamp(this.DomeHeight, 2000, RADIUS_FE);
    this.RayParameter = clamp(this.RayParameter, 0.5, 2);
    this.RayTarget = clamp(this.RayTarget, 0, 1);
    this.RaySource = clamp(this.RaySource, 0, 2);
    this.Pressure = clamp(this.Pressure, 500, 1100);
    this.Temperature = clamp(this.Temperature, 250, 310);
    this.MapRelief = clamp(this.MapRelief, 0, 40);
    if (!MAP_STYLES.includes(this.MapStyle)) this.MapStyle = "real";
    this.RadiusSphere = Math.min(clamp(this.RadiusSphere, 2000, 5000), this.DomeHeight);
    this.CameraDistance = Math.max(this.CameraDistance, 2 * this.DomeSize * RADIUS_FE);
    const view = clampView(this.WorldShape, RADIUS_FE, this.ViewX, this.ViewZ);
    this.ViewX = view.x;
    this.ViewZ = view.z;
    this.ViewTilt = clamp(this.ViewTilt, 0, 80);
    this.ViewTwist = ((this.ViewTwist % 360) + 360) % 360;
    this.LookYaw = clamp(this.LookYaw, -90, 90);
    this.LookPitch = clamp(this.LookPitch, -60, 60);
    // Se puede alejar por debajo de 1 para ver el mundo entero con aire alrededor.
    this.Zoom = clamp(this.Zoom, this.WorldShape === "sphere" ? 0.3 : 0.55, 100);

    this.WalkAltitude = clamp(
      this.WalkAltitude,
      MIN_ALTITUDE_M,
      ceilingAltitude(this.WorldShape, this.ObserverLat, this.DomeSize, this.DomeHeight, RADIUS_FE),
    );
    this.Visibility = clamp(this.Visibility, 100, 1_000_000);
    this.WalkPitch = clamp(this.WalkPitch, -PITCH_LIMIT, PITCH_LIMIT);
    this.WalkFov = clamp(this.WalkFov, WALK_FOV_MIN, WALK_FOV_MAX);
    this.WalkHeading = ((this.WalkHeading % 360) + 360) % 360;
    if (!this.WalkMode) this.HorizonMode = false;
    if (!(REFRACTIONS as readonly string[]).includes(this.Refraction)) this.Refraction = "pt";
    this.FocalMm = clamp(this.FocalMm, FOCAL_MIN_MM, FOCAL_MAX_MM);
    this.TargetDistance = clamp(this.TargetDistance, 0, 500_000);
    this.Target2Distance = clamp(this.Target2Distance, 0, 500_000);
    this.TargetHeight = clamp(this.TargetHeight, 1, 9000);
    this.Target2Height = clamp(this.Target2Height, 1, 9000);

    this.derived = compute(
      this.DateTime,
      this.ObserverLat,
      this.ObserverLong,
      this.WorldShape,
      this.DomeSize,
      this.DomeHeight,
      this.RadiusSphere,
    );
    for (const listener of this.listeners) listener();
  }

  /** Aplica un estado parcial (JSON pegado, demo, URL) y reajusta. */
  apply(partial: Partial<SavedState>): void {
    const target = this as unknown as Record<string, unknown>;
    for (const key of SAVABLE) {
      const value = partial[key];
      if (value === undefined) continue;
      if (key === "WorldShape") {
        if (isShape(value)) target[key] = value;
        continue;
      }
      if (typeof value === typeof target[key]) target[key] = value;
    }
    this.update();
  }

  toJSON(): SavedState {
    const output = {} as SavedState;
    const source = this as unknown as Record<string, unknown>;
    for (const key of SAVABLE) output[key] = source[key] as number | string | boolean;
    return output;
  }

  static fromJSON(text: string): SimState {
    return new SimState(JSON.parse(text) as Partial<SavedState>);
  }

  /** Avanza (o retrocede) días de simulación. */
  advance(days: number): void {
    this.DateTime += days;
    this.update();
  }

  /** Cambia la forma del mundo, como el botón que cicla de Godot. */
  cycleShape(order: readonly Shape[]): Shape {
    const i = order.indexOf(this.WorldShape);
    this.WorldShape = order[(i + 1) % order.length] ?? "disc";
    this.update();
    return this.WorldShape;
  }

  /** Entra a pie en un lugar, mirando por los ojos del personaje. */
  explore(lat = this.ObserverLat, lng = this.ObserverLong): void {
    Object.assign(this, {
      ObserverLat: lat,
      ObserverLong: lng,
      WalkMode: true,
      HorizonMode: false,
      FocalMm: FOCAL_FIRST_PERSON_MM,
      HeroPhase: "walk" as HeroPhase,
    });
    this.WalkFov = WALK_FOV;
    this.WalkPitch = 0;
    this.update();
  }

  /** Sale a la vista orbital centrada en donde se estaba. */
  leaveExplore(): void {
    this.WalkMode = false;
    this.HeroPhase = "walk";
    Object.assign(this, viewAt(this.WorldShape, RADIUS_FE, this.ObserverLat, this.ObserverLong));
    this.update();
  }

  /** Vista desde arriba con Greenwich en lo alto (en el plano, norte arriba). */
  faceDial(): void {
    Object.assign(this, {
      WalkMode: false,
      CameraDirection: 0,
      CameraHeight: 89.9,
      ViewX: 0,
      ViewZ: 0,
      ViewTilt: 0,
      ViewTwist: 0,
      LookYaw: 0,
      LookPitch: 0,
      Zoom: 1,
    });
    this.update();
  }

  /** Vuelve a la vista de partida: centrada, sin inclinar y con el norte arriba. */
  resetView(): void {
    Object.assign(this, { ViewX: 0, ViewZ: 0, ViewTilt: 0, ViewTwist: 0, LookYaw: 0, LookPitch: 0 });
  }

}
