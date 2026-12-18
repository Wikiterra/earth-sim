/**
 * capas-diagrama.ts — capas de diagrama sobre el mundo 3D (órbitas, domo
 * personal, estrellas de muestra, observador y rayos de la Tierra).
 *
 * Port de `earth-sim-godot/world/diagram_layers.gd` a Three.js: la geometría
 * viene de `core/diagrama.ts` (modelo en km, z arriba) y aquí solo se decide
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
  domeLatitude,
  earthRays,
  groundCircle,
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
} from "../core/diagrama";
import type { Punto } from "../core/geometria-mundo";
import type { Estado } from "../sim/estado";
import { aThree } from "./espacio";

const DOME_AXIS = new Color(0.35, 0.45, 1.0);
const PERSONAL = new Color(0, 0, 0);
const SUN = new Color("orange");
const MOON = new Color(0.45, 0.85, 0.45);
const MOON_RAY = new Color(0.75, 0.75, 0.75);
const NORTH = new Color(1.0, 0.2, 0.2);
const SOUTH = new Color(0.3, 0.45, 1.0);
const SUN_TRACK = new Color(1.0, 0.25, 0.25);
const MOON_TRACK = new Color(0.3, 0.9, 0.3);
const NEGRO = new Color(0, 0, 0);
const AMARILLO = new Color(1, 1, 0);

interface Lote {
  lineas: Punto[][];
  color: Color;
  opacidad?: number;
}

function geometriaLineas(lotes: Lote[]): BufferGeometry {
  const posiciones: number[] = [];
  const colores: number[] = [];
  for (const lote of lotes) {
    const { r, g, b } = lote.color;
    const a4 = lote.opacidad ?? 1;
    for (const linea of lote.lineas) {
      for (let i = 1; i < linea.length; i += 1) {
        const a = aThree(linea[i - 1]!);
        const e = aThree(linea[i]!);
        posiciones.push(a.x, a.y, a.z, e.x, e.y, e.z);
        colores.push(r, g, b, a4, r, g, b, a4);
      }
    }
  }
  const geometria = new BufferGeometry();
  geometria.setAttribute("position", new Float32BufferAttribute(posiciones, 3));
  geometria.setAttribute("color", new Float32BufferAttribute(colores, 4));
  return geometria;
}

interface Capa {
  objeto: LineSegments;
  clave: string;
}

function aLoLargo(origin: Punto, dir: Punto, distancia: number): Punto {
  return [origin[0] + dir[0] * distancia, origin[1] + dir[1] * distancia, origin[2] + dir[2] * distancia];
}

function colorHsv(h: number, s: number, v: number, opacidad = 1): Color {
  return new Color().setHSL(h, s, Math.min(1, v) * 0.5).multiplyScalar(opacidad);
}

export class CapasDiagrama {
  readonly grupo = new Group();
  private readonly capas = new Map<string, Capa>();
  private readonly material = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });

  constructor() {
    this.grupo.name = "capas-diagrama";
  }

  private poner(nombre: string, visible: boolean, clave: string, construir: () => Lote[]): void {
    let capa = this.capas.get(nombre);
    if (!capa) {
      const objeto = new LineSegments(new BufferGeometry(), this.material);
      objeto.frustumCulled = false;
      objeto.renderOrder = 4;
      this.grupo.add(objeto);
      capa = { objeto, clave: "" };
      this.capas.set(nombre, capa);
    }
    capa.objeto.visible = visible;
    if (visible && capa.clave !== clave) {
      capa.clave = clave;
      capa.objeto.geometry.dispose();
      capa.objeto.geometry = geometriaLineas(construir());
    }
  }

  actualizar(e: Estado): void {
    const d = e.derived;
    const shape = e.WorldShape;
    const plano = shape !== "sphere";
    const rot = d.EarthRotAngle;
    const obs = d.ObserverFeCoord as Punto;
    const lat = e.ObserverLat;
    const lng = e.ObserverLong;
    const radius = e.RadiusSphere;
    const domeSize = e.DomeSize;
    const domeHeight = e.DomeHeight;
    const enOrbita = !e.WalkMode;
    const modoObservador = e.RayTarget < 0.5;
    const base = `|${shape}|${lat}|${lng}`;

    // Rejilla del mundo: marcas de los polos, en la misma capa que la rejilla.
    this.poner("polos", enOrbita && e.ShowFeGrid && shape !== "rect", `${shape}`, () => {
      const lotes: Lote[] = [{ lineas: lifted(poleMark(shape, 90), shape), color: NORTH }];
      if (shape === "sphere") lotes.push({ lineas: lifted(poleMark(shape, -90), shape), color: SOUTH });
      return lotes;
    });

    // Observador: cruz de norte sur y este en la superficie.
    this.poner("observador", enOrbita && modoObservador, base, () => {
      const b = surfaceBasis(shape, lat, lng);
      const arm = 500;
      const lotes: Lote[] = [
        { lineas: lifted([[b.o, aLoLargo(b.o, b.n, arm)]], shape), color: NORTH },
        { lineas: lifted([[b.o, aLoLargo(b.o, b.n, -arm)]], shape), color: SOUTH },
        { lineas: lifted([[aLoLargo(b.o, b.e, -arm), aLoLargo(b.o, b.e, arm)]], shape), color: NEGRO, opacidad: 0.85 },
      ];
      if (shape === "disc") lotes.push({ lineas: lifted([[b.o, [0, 0, 0]]], shape), color: NORTH, opacidad: 0.5 });
      return lotes;
    });

    // Órbita del sol y de la luna; en el disco, sus paralelos del domo.
    const ahora = `${e.DateTime}|${shape}|${domeSize}|${domeHeight}`;
    this.poner("sol_track", e.ShowSunTrack, ahora, () => {
      const lotes: Lote[] = [
        { lineas: [track(true, e.DateTime, shape, domeSize, domeHeight)], color: SUN_TRACK, opacidad: 0.7 },
      ];
      if (shape === "disc") {
        lotes.push({
          lineas: [domeLatitude(AXIAL_TILT, domeSize, domeHeight), domeLatitude(-AXIAL_TILT, domeSize, domeHeight)],
          color: DOME_AXIS,
          opacidad: 0.7,
        });
        const sol = d.SunCelestLatLong as { lat: number };
        lotes.push({ lineas: [domeLatitude(sol.lat, domeSize, domeHeight)], color: SUN });
      }
      return lotes;
    });
    this.poner("luna_track", e.ShowMoonTrack, ahora, () => {
      const lotes: Lote[] = [
        { lineas: [track(false, e.DateTime, shape, domeSize, domeHeight)], color: MOON_TRACK, opacidad: 0.7 },
      ];
      if (shape === "disc") {
        const luna = d.MoonCelestLatLong as { lat: number };
        lotes.push({ lineas: [domeLatitude(luna.lat, domeSize, domeHeight)], color: MOON_RAY });
      }
      return lotes;
    });

    // Domo personal: un concepto de los mundos planos.
    const claveCielo = `${base}|${e.DateTime}|${radius}`;
    this.poner("domo_personal", e.ShowSphere && plano && modoObservador && enOrbita, `${claveCielo}|${e.ShowStars}`, () => {
      const lotes: Lote[] = [
        { lineas: personalDomeGrid(lat, lng, rot, obs, radius), color: PERSONAL, opacidad: 0.25 },
        { lineas: personalDomeLatitude(0, lat, lng, rot, obs, radius), color: PERSONAL, opacidad: 0.6 },
        { lineas: lifted([groundCircle(obs, radius)], shape), color: PERSONAL, opacidad: 0.85 },
      ];
      if (!e.ShowStars) {
        const sol = d.SunCelestLatLong as { lat: number };
        const luna = d.MoonCelestLatLong as { lat: number };
        const norte = personalDomePoint(90, 0, lat, lng, rot, obs, radius);
        const sur = personalDomePoint(-90, 0, lat, lng, rot, obs, radius);
        lotes.push(
          { lineas: personalDomeLatitude(sol.lat, lat, lng, rot, obs, radius), color: SUN },
          { lineas: personalDomeLatitude(luna.lat, lat, lng, rot, obs, radius), color: MOON },
          { lineas: clipAboveGround([obs, norte]), color: NORTH },
          { lineas: clipAboveGround([obs, sur]), color: SOUTH },
        );
      }
      return lotes;
    });

    // Estrellas de muestra sobre el domo personal (planos) o sobre el domo grande (disco).
    this.poner("estrellas_domo_personal", e.ShowStars && e.ShowSphere && plano && modoObservador, claveCielo, () => {
      const lotes: Lote[] = [];
      for (const star of sampleStars()) {
        const p = personalDomePoint(star.lat, star.lng, lat, lng, rot, obs, radius);
        if (p[2] > 0) {
          lotes.push({ lineas: starMark(p, star.big ? 130 : 70), color: colorHsv(star.hue, 1, 1) });
        }
      }
      return lotes;
    });
    this.poner(
      "estrellas_domo_grande",
      e.ShowStars && shape === "disc" && modoObservador,
      `${claveCielo}|${domeSize}|${domeHeight}`,
      () => {
        const lotes: Lote[] = [];
        for (const star of sampleStars()) {
          const visto = personalDomePoint(star.lat, star.lng, lat, lng, rot, obs, radius)[2] > 0;
          const centro = rotZ(domeCoord(star.lat, star.lng, domeSize, domeHeight), -rot);
          lotes.push({
            lineas: starMark(centro, star.big ? 420 : 220),
            color: colorHsv(star.hue, 1, 1),
            opacidad: visto ? 1 : 0.3,
          });
        }
        return lotes;
      },
    );

    // Rayos de la Tierra (cuando el objetivo es la Tierra, RayTarget ≥ 0,5).
    const fuente = Math.round(e.RaySource);
    const claveRayos = `${base}|${e.RayTarget}|${fuente}|${e.ShowManyRays}|${e.RayParameter}|${e.DateTime}|${domeSize}|${domeHeight}|${radius}|${e.ShowShadow}`;
    this.poner("rayos_tierra", enOrbita && !modoObservador, claveRayos, () => {
      const celest =
        fuente === 0
          ? (d.SunCelestCoord as Punto)
          : fuente === 1
            ? (d.MoonCelestCoord as Punto)
            : observerStarCelest(lat, lng);
      const sombraSol = fuente === 2 && e.ShowShadow ? (d.SunCelestCoord as Punto) : null;
      const lotes: Lote[] = [];
      for (const rayo of earthRays(
        celest,
        rot,
        shape,
        domeSize,
        domeHeight,
        radius,
        e.RayParameter,
        e.ShowManyRays,
        sombraSol,
      )) {
        const hue = 1 - toRange(rayo.lat + 90, 180) / 180;
        lotes.push({ lineas: [rayo.line], color: colorHsv(hue, 1, 1), opacidad: 0.7 });
      }
      if (fuente === 2 && shape === "disc") {
        const centro = rotZ(domeCoord(lat, lng, domeSize, domeHeight), -rot);
        lotes.push({ lineas: starMark(centro, 420), color: AMARILLO });
      }
      return lotes;
    });
  }

  dispose(): void {
    for (const capa of this.capas.values()) {
      capa.objeto.geometry.dispose();
      this.grupo.remove(capa.objeto);
    }
    this.capas.clear();
    this.material.dispose();
  }
}
