/**
 * diagram-layers.ts — capas de diagrama sobre el mundo 3D (órbitas, domo
 * personal, estrellas de muestra, observador y rayos de la Tierra).
 *
 * Port de `earth-sim-godot/world/diagram_layers.gd` a Three.js: la geometría
 * viene de `core/diagram.ts` (modelo en km, z arriba) y aquí solo se decide
 * qué se ve, de qué color y cuándo se rehace.
 */

import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
} from "three";
import { AXIAL_TILT, domeCoord, rotZ, toRange } from "../core/astro";
import {
  clipAboveGround,
  clipInside,
  domeLatitude,
  earthRays,
  groundCircle,
  insideWorld,
  lifted,
  observerStarCelest,
  personalDomeGrid,
  personalDomeLatitude,
  personalDomePoint,
  poleMark,
  sampleStars,
  starMark,
  surfaceBasis,
  track,
} from "../core/diagram";
import type { ModelPoint } from "../core/world-geometry";
import type { SimState } from "../sim/state";
import { aThree } from "./space";

const DOME_AXIS = new Color(0.35, 0.45, 1.0);
/** Dorado, para distinguirlo del domo grande (plateado) y que se vea de noche. */
const PERSONAL = new Color("#ffc93c");
const SUN = new Color("orange");
const MOON = new Color(0.45, 0.85, 0.45);
const MOON_RAY = new Color(0.75, 0.75, 0.75);
const NORTH = new Color(1.0, 0.2, 0.2);
const SOUTH = new Color(0.3, 0.45, 1.0);
const SUN_TRACK = new Color(1.0, 0.25, 0.25);
const MOON_TRACK = new Color(0.3, 0.9, 0.3);
const BLACK = new Color(0, 0, 0);
const YELLOW = new Color(1, 1, 0);

interface Batch {
  lineList: ModelPoint[][];
  color: Color;
  opacity?: number;
}

function lineGeometry(batches: Batch[]): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  for (const batch of batches) {
    const { r, g, b } = batch.color;
    const a4 = batch.opacity ?? 1;
    for (const timeline of batch.lineList) {
      for (let i = 1; i < timeline.length; i += 1) {
        const a = aThree(timeline[i - 1]!);
        const e = aThree(timeline[i]!);
        positions.push(a.x, a.y, a.z, e.x, e.y, e.z);
        colors.push(r, g, b, a4, r, g, b, a4);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
  return geometry;
}

interface Layer {
  object: LineSegments;
  key: string;
}

function along(origin: ModelPoint, dir: ModelPoint, distance: number): ModelPoint {
  return [origin[0] + dir[0] * distance, origin[1] + dir[1] * distance, origin[2] + dir[2] * distance];
}

function hsvColor(h: number, s: number, v: number, opacity = 1): Color {
  return new Color().setHSL(h, s, Math.min(1, v) * 0.5).multiplyScalar(opacity);
}

export class DiagramLayers {
  readonly group = new Group();
  private readonly layers = new Map<string, Layer>();
  private readonly material = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });

  constructor() {
    this.group.name = "capas-diagrama";
  }

  private setOpen(label: string, shown: boolean, key: string, build: () => Batch[]): void {
    let layer = this.layers.get(label);
    if (!layer) {
      const object = new LineSegments(new BufferGeometry(), this.material);
      object.frustumCulled = false;
      object.renderOrder = 4;
      this.group.add(object);
      layer = { object, key: "" };
      this.layers.set(label, layer);
    }
    layer.object.visible = shown;
    if (shown && layer.key !== key) {
      layer.key = key;
      layer.object.geometry.dispose();
      layer.object.geometry = lineGeometry(build());
    }
  }

  refresh(e: SimState): void {
    const d = e.derived;
    const shape = e.WorldShape;
    const flat = shape !== "sphere";
    const rot = d.EarthRotAngle;
    const obs = d.ObserverFeCoord as ModelPoint;
    const lat = e.ObserverLat;
    const lng = e.ObserverLong;
    const radius = e.RadiusSphere;
    const domeSize = e.DomeSize;
    const domeHeight = e.DomeHeight;
    const inOrbit = !e.WalkMode;
    const observerMode = e.RayTarget < 0.5;
    const base = `|${shape}|${lat}|${lng}`;

    // Rejilla del mundo: marcas de los polos, en la misma capa que la rejilla.
    this.setOpen("polos", inOrbit && e.ShowFeGrid && shape !== "rect", `${shape}`, () => {
      const batches: Batch[] = [{ lineList: lifted(poleMark(shape, 90), shape), color: NORTH }];
      if (shape === "sphere") batches.push({ lineList: lifted(poleMark(shape, -90), shape), color: SOUTH });
      return batches;
    });

    // Observador: cruz de norte sur y este en la superficie.
    this.setOpen("observador", inOrbit && observerMode, base, () => {
      const b = surfaceBasis(shape, lat, lng);
      const arm = 500;
      const batches: Batch[] = [
        { lineList: lifted([[b.o, along(b.o, b.n, arm)]], shape), color: NORTH },
        { lineList: lifted([[b.o, along(b.o, b.n, -arm)]], shape), color: SOUTH },
        { lineList: lifted([[along(b.o, b.e, -arm), along(b.o, b.e, arm)]], shape), color: BLACK, opacity: 0.85 },
      ];
      if (shape === "disc") batches.push({ lineList: lifted([[b.o, [0, 0, 0]]], shape), color: NORTH, opacity: 0.5 });
      return batches;
    });

    // Órbita del sol y de la luna; en el disco, sus paralelos del domo.
    const now = `${e.DateTime}|${shape}|${domeSize}|${domeHeight}`;
    this.setOpen("sol_track", e.ShowSunTrack, now, () => {
      const batches: Batch[] = [
        { lineList: [track(true, e.DateTime, shape, domeSize, domeHeight)], color: SUN_TRACK, opacity: 0.7 },
      ];
      if (shape === "disc") {
        batches.push({
          lineList: [domeLatitude(AXIAL_TILT, domeSize, domeHeight), domeLatitude(-AXIAL_TILT, domeSize, domeHeight)],
          color: DOME_AXIS,
          opacity: 0.7,
        });
        const sunDirection = d.SunCelestLatLong as { lat: number };
        batches.push({ lineList: [domeLatitude(sunDirection.lat, domeSize, domeHeight)], color: SUN });
      }
      return batches;
    });
    this.setOpen("luna_track", e.ShowMoonTrack, now, () => {
      const batches: Batch[] = [
        { lineList: [track(false, e.DateTime, shape, domeSize, domeHeight)], color: MOON_TRACK, opacity: 0.7 },
      ];
      if (shape === "disc") {
        const moonValue = d.MoonCelestLatLong as { lat: number };
        batches.push({ lineList: [domeLatitude(moonValue.lat, domeSize, domeHeight)], color: MOON_RAY });
      }
      return batches;
    });

    // Domo personal: un concepto de los mundos planos. Lo que se sale del mundo no se ve.
    const skyKey = `${base}|${e.DateTime}|${radius}|${domeSize}|${domeHeight}`;
    const inside = insideWorld(shape, domeSize, domeHeight);
    this.setOpen("domo_personal", e.ShowSphere && flat && observerMode && inOrbit, `${skyKey}|${e.ShowStars}`, () => {
      const batches: Batch[] = [
        { lineList: personalDomeGrid(lat, lng, rot, obs, radius), color: PERSONAL, opacity: 0.4 },
        { lineList: personalDomeLatitude(0, lat, lng, rot, obs, radius), color: PERSONAL, opacity: 0.75 },
        { lineList: [groundCircle(obs, radius)], color: PERSONAL, opacity: 0.95 },
      ];
      if (!e.ShowStars) {
        const sunDirection = d.SunCelestLatLong as { lat: number };
        const moonValue = d.MoonCelestLatLong as { lat: number };
        const north = personalDomePoint(90, 0, lat, lng, rot, obs, radius);
        const south = personalDomePoint(-90, 0, lat, lng, rot, obs, radius);
        batches.push(
          { lineList: personalDomeLatitude(sunDirection.lat, lat, lng, rot, obs, radius), color: SUN },
          { lineList: personalDomeLatitude(moonValue.lat, lat, lng, rot, obs, radius), color: MOON },
          { lineList: clipAboveGround([obs, north]), color: NORTH },
          { lineList: clipAboveGround([obs, south]), color: SOUTH },
        );
      }
      return batches.map((batch) => ({ ...batch, lineList: lifted(clipInside(batch.lineList, inside), shape) }));
    });

    // Estrellas de muestra sobre el domo personal (planos) o sobre el domo grande (disco).
    this.setOpen("estrellas_domo_personal", e.ShowStars && e.ShowSphere && flat && observerMode, skyKey, () => {
      const batches: Batch[] = [];
      for (const star of sampleStars()) {
        const p = personalDomePoint(star.lat, star.lng, lat, lng, rot, obs, radius);
        if (p[2] > 0 && inside(p)) {
          batches.push({ lineList: starMark(p, star.big ? 130 : 70), color: hsvColor(star.hue, 1, 1) });
        }
      }
      return batches;
    });
    this.setOpen(
      "estrellas_domo_grande",
      e.ShowStars && shape === "disc" && observerMode,
      skyKey,
      () => {
        const batches: Batch[] = [];
        for (const star of sampleStars()) {
          const seen = personalDomePoint(star.lat, star.lng, lat, lng, rot, obs, radius)[2] > 0;
          const middle = rotZ(domeCoord(star.lat, star.lng, domeSize, domeHeight), -rot);
          batches.push({
            lineList: starMark(middle, star.big ? 420 : 220),
            color: hsvColor(star.hue, 1, 1),
            opacity: seen ? 1 : 0.3,
          });
        }
        return batches;
      },
    );

    // Rayos de la Tierra (cuando el objetivo es la Tierra, RayTarget ≥ 0,5).
    const sourceBody = Math.round(e.RaySource);
    const raysKey = `${base}|${e.RayTarget}|${sourceBody}|${e.ShowManyRays}|${e.RayParameter}|${e.DateTime}|${domeSize}|${domeHeight}|${radius}|${e.ShowShadow}`;
    this.setOpen("rayos_tierra", inOrbit && !observerMode, raysKey, () => {
      const celest =
        sourceBody === 0
          ? (d.SunCelestCoord as ModelPoint)
          : sourceBody === 1
            ? (d.MoonCelestCoord as ModelPoint)
            : observerStarCelest(lat, lng);
      const sunShadow = sourceBody === 2 && e.ShowShadow ? (d.SunCelestCoord as ModelPoint) : null;
      const batches: Batch[] = [];
      for (const ray of earthRays(
        celest,
        rot,
        shape,
        domeSize,
        domeHeight,
        radius,
        e.RayParameter,
        e.ShowManyRays,
        sunShadow,
      )) {
        const hue = 1 - toRange(ray.lat + 90, 180) / 180;
        batches.push({ lineList: [ray.line], color: hsvColor(hue, 1, 1), opacity: 0.7 });
      }
      if (sourceBody === 2 && shape === "disc") {
        const middle = rotZ(domeCoord(lat, lng, domeSize, domeHeight), -rot);
        batches.push({ lineList: starMark(middle, 420), color: YELLOW });
      }
      return batches;
    });
  }

  dispose(): void {
    for (const layer of this.layers.values()) {
      layer.object.geometry.dispose();
      this.group.remove(layer.object);
    }
    this.layers.clear();
    this.material.dispose();
  }
}
