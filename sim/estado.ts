/**
 * estado.ts — estado único de la simulación.
 *
 * Port de `earth-sim-godot/sim/sim_state.gd` (autoload `Sim`). Quien cambie una
 * propiedad llama a `update()`; `update()` acota, recalcula `derived` y avisa a
 * los suscriptores. Nadie más guarda estado.
 *
 * Los nombres van en PascalCase a propósito: son los de `FeDomeAppMetaData` en
 * la web y los datos de los demos los referencian tal cual, igual que el JSON de
 * "Copiar estado" de Godot.
 */

import { compute, RADIUS_FE, type Derivado } from "../core/astro";
import {
  MAX_ALTITUDE_M,
  MIN_ALTITUDE_M,
  PITCH_LIMIT,
  WALK_FOV,
  WALK_FOV_MAX,
  WALK_FOV_MIN,
} from "../core/caminante";
import { FOCAL_MAX_MM, FOCAL_MIN_MM, REFRACCIONES } from "../core/vista-horizonte";
import { esForma, wrapLng, type Forma } from "../core/geometria-mundo";
import type { Carta, EstrellaFija } from "../core/natal";

/** Propiedades que forman el estado guardable (las mismas que Godot). */
export const GUARDABLES = [
  "ObserverLat",
  "ObserverLong",
  "Zoom",
  "CameraDirection",
  "CameraHeight",
  "CameraDistance",
  "DateTime",
  "DomeSize",
  "DomeHeight",
  "RadiusSphere",
  "WorldShape",
  "ShowFeGrid",
  "ShowShadow",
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

export type ClaveGuardable = (typeof GUARDABLES)[number];

export type EstadoGuardado = Record<ClaveGuardable, number | string | boolean>;

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

export class Estado {
  ObserverLat = 0;
  ObserverLong = 15;
  Zoom = 1.4;
  CameraDirection = 30;
  CameraHeight = 25;
  /** km */
  CameraDistance = 200150;
  /** Días desde el 1.1.2017 00:00 UTC. */
  DateTime = 360.5;
  DomeSize = 1;
  /** km */
  DomeHeight = 9000;
  /** km */
  RadiusSphere = 5000;
  WorldShape: Forma = "disc";
  ShowFeGrid = true;
  ShowShadow = true;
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

  WalkMode = false;
  WalkHeading = 0;
  WalkPitch = 0;
  /** Altura del ojo sobre el suelo, m (1,7 = de pie). */
  WalkAltitude = 1.7;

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
  chart: Carta | null = null;
  /** Aspecto bajo el puntero en la rueda de la carta, para su arco en 3D. */
  chartHover: { a: string; b: string; kind: string } | null = null;
  /** Catálogo de estrellas fijas cargado al arrancar (para las capas 3D). */
  estrellasCatalogo: EstrellaFija[] = [];

  /** Resultado de `astro.compute` para el estado actual. */
  derived: Derivado;

  /** `true` mientras la simulación avanza sola. */
  playing = false;

  private readonly oyentes = new Set<() => void>();

  constructor(parcial: Partial<EstadoGuardado> = {}) {
    this.derived = compute(this.DateTime, this.ObserverLat, this.ObserverLong, this.WorldShape, this.DomeSize, this.DomeHeight, this.RadiusSphere);
    if (Object.keys(parcial).length > 0) this.aplicar(parcial);
    else this.update();
  }

  /** Se llama cuando cambia cualquier cosa. Devuelve la función para darse de baja. */
  on(cambio: () => void): () => void {
    this.oyentes.add(cambio);
    return () => this.oyentes.delete(cambio);
  }

  /** Acota, recalcula `derived` y avisa. */
  update(): void {
    if (!esForma(this.WorldShape)) this.WorldShape = "disc";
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
    this.RadiusSphere = Math.min(clamp(this.RadiusSphere, 2000, 5000), this.DomeHeight);
    this.CameraDistance = Math.max(this.CameraDistance, 2 * this.DomeSize * RADIUS_FE);
    // Se puede alejar por debajo de 1 para ver el mundo entero con aire alrededor.
    this.Zoom = clamp(this.Zoom, this.WorldShape === "sphere" ? 0.3 : 0.55, this.WorldShape === "sphere" ? 40 : 10);

    this.WalkAltitude = clamp(this.WalkAltitude, MIN_ALTITUDE_M, MAX_ALTITUDE_M);
    this.WalkPitch = clamp(this.WalkPitch, -PITCH_LIMIT, PITCH_LIMIT);
    this.WalkFov = clamp(this.WalkFov, WALK_FOV_MIN, WALK_FOV_MAX);
    this.WalkHeading = ((this.WalkHeading % 360) + 360) % 360;
    if (!this.WalkMode) this.HorizonMode = false;
    if (!(REFRACCIONES as readonly string[]).includes(this.Refraction)) this.Refraction = "pt";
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
    for (const oyente of this.oyentes) oyente();
  }

  /** Aplica un estado parcial (JSON pegado, demo, URL) y reajusta. */
  aplicar(parcial: Partial<EstadoGuardado>): void {
    const destino = this as unknown as Record<string, unknown>;
    for (const clave of GUARDABLES) {
      const valor = parcial[clave];
      if (valor === undefined) continue;
      if (clave === "WorldShape") {
        if (esForma(valor)) destino[clave] = valor;
        continue;
      }
      if (typeof valor === typeof destino[clave]) destino[clave] = valor;
    }
    this.update();
  }

  toJSON(): EstadoGuardado {
    const salida = {} as EstadoGuardado;
    const origen = this as unknown as Record<string, unknown>;
    for (const clave of GUARDABLES) salida[clave] = origen[clave] as number | string | boolean;
    return salida;
  }

  static desdeJSON(texto: string): Estado {
    return new Estado(JSON.parse(texto) as Partial<EstadoGuardado>);
  }

  /** Avanza (o retrocede) días de simulación. */
  avanzar(dias: number): void {
    this.DateTime += dias;
    this.update();
  }

  /** Cambia la forma del mundo, como el botón que cicla de Godot. */
  ciclarForma(orden: readonly Forma[]): Forma {
    const i = orden.indexOf(this.WorldShape);
    this.WorldShape = orden[(i + 1) % orden.length] ?? "disc";
    this.update();
    return this.WorldShape;
  }
}

