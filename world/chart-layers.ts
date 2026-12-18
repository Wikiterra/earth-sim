/**
 * chart-layers.ts — capas 3D del modo Carta: lugar de nacimiento, cuerpos,
 * subpuntos, zodiaco, estrellas del catálogo, ejes AC/MC y arco del aspecto
 * bajo el puntero.
 *
 * Port de `earth-sim-godot/world/chart_layers.gd`: la geometría sale de
 * `core/chart-sky.ts` y `core/natal.ts`; aquí se decide qué se ve, de qué
 * color y cuándo se rehace. Las etiquetas son DOM proyectado por CSS2DRenderer.
 */

import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Points,
  ShaderMaterial,
  type PerspectiveCamera,
} from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { RADIUS_FE, bodySubPoint, coordToLatLng, latLngToCoord } from "../core/astro";
import {
  eclipticBand,
  eclipticToSim,
  scenePos,
  toSimCelest,
  type LatLng,
} from "../core/chart-sky";
import { surfaceBasis, type TangentBasis } from "../core/diagram";
import { latLngToScene, type Shape, type ModelPoint } from "../core/world-geometry";
import { equatorialOfDate, type ChartBody, type FixedStar } from "../core/natal";
import type { SimState } from "../sim/state";
import { UNITS_PER_KM, aThree } from "./space";

const LIFT_KM = 20;
const BAND_SAMPLES = 360;
const ARC_SAMPLES = 48;
const ARC_WIDTH_DEG = 0.35;
const ZODIAC_HALF = 8;
const JUMP_KM = 5000;
const BODY_KM = 260;
const STAR_BRIGHT_KM = 150;
const STAR_FAINT_KM = 28;
const DOT_CORE = 0.45;
const STAR_LABEL_MAX_MAG = 2.5;
const LABEL_STACK_DEG = 6;
const LABEL_STEP_PX = 34;
const JD_MIN = 2378496.5;
const JD_MAX = 2488434.5;

const PLACE = new Color(1.0, 0.2, 0.75);
const ZODIAC = new Color(0.85, 0.75, 1.0);
const ZODIAC_EDGE = new Color(0.85, 0.75, 1.0);
const AXIS_AC = new Color(1, 0.35, 0.35);
const AXIS_MC = new Color(0.35, 0.75, 1.0);
const STAR = new Color(0.8, 0.85, 1.0);
const STAR_CONJ = new Color(1, 1, 1);
const STAR_CONJ_LABEL = new Color(0.95, 0.88, 0.6);

const BODY_GLYPHS: Record<string, string> = {
  sun: "☉",
  moon: "☽",
  mercury: "☿",
  venus: "♀",
  mars: "♂",
  jupiter: "♃",
  saturn: "♄",
  uranus: "♅",
  neptune: "♆",
  pluto: "♇",
  chiron: "⚷",
  node: "☊",
  asc: "AC",
  mc: "MC",
};
const SIGN_GLYPHS = ["♈\uFE0E", "♉\uFE0E", "♊\uFE0E", "♋\uFE0E", "♌\uFE0E", "♍\uFE0E", "♎\uFE0E", "♏\uFE0E", "♐\uFE0E", "♑\uFE0E", "♒\uFE0E", "♓\uFE0E"];
const BODY_COLORS: Record<string, Color> = {
  sun: new Color(1.0, 0.9, 0.25),
  moon: new Color(0.85, 0.85, 1.0),
  mercury: new Color(0.65, 0.9, 1.0),
  venus: new Color(1.0, 0.6, 0.85),
  mars: new Color(1.0, 0.25, 0.2),
  jupiter: new Color(0.8, 0.6, 1.0),
  saturn: new Color(0.85, 0.75, 0.45),
  uranus: new Color(0.3, 0.95, 0.85),
  neptune: new Color(0.35, 0.5, 1.0),
  pluto: new Color(0.75, 0.4, 0.4),
  chiron: new Color(0.6, 1.0, 0.6),
  node: new Color(0.9, 0.9, 0.9),
};
const ASPECT_COLORS: Record<string, Color> = {
  conj: new Color(0.18, 0.68, 0.32),
  opp: new Color(0.9, 0.27, 0.23),
  sq: new Color(0.9, 0.27, 0.23),
  tri: new Color(0.23, 0.48, 0.9),
  sext: new Color(0.23, 0.48, 0.9),
};

interface Batch {
  lineList: ModelPoint[][];
  color: Color;
}

interface SkyPoint {
  pos: ModelPoint;
  radiusKm: number;
  color: Color;
}

interface SkyLabel {
  pos: ModelPoint;
  text: string;
  color: Color;
  rise: number;
  size: number;
}

interface Definition {
  lineList?: Batch[];
  points?: SkyPoint[];
  labelList?: SkyLabel[];
}

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

function lightenedColor(color: Color, k: number): Color {
  return color.clone().lerp(new Color(1, 1, 1), k);
}

function split(timeline: ModelPoint[]): ModelPoint[][] {
  const parts: ModelPoint[][] = [];
  let piece: ModelPoint[] = [];
  for (const p of timeline) {
    const q = piece[piece.length - 1];
    if (q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > JUMP_KM) {
      if (piece.length > 1) parts.push(piece);
      piece = [];
    }
    piece.push(p);
  }
  if (piece.length > 1) parts.push(piece);
  return parts;
}

function liftUp(lineList: ModelPoint[][], shape: Shape): ModelPoint[][] {
  const k = (RADIUS_FE + LIFT_KM) / RADIUS_FE;
  return lineList.map((timeline) =>
    timeline.map((p) => (shape === "sphere" ? ([p[0] * k, p[1] * k, p[2] * k] as ModelPoint) : ([p[0], p[1], p[2] + LIFT_KM] as ModelPoint))),
  );
}

function cross(base: TangentBasis, arm: number): ModelPoint[] {
  const a = (source: ModelPoint, dir: ModelPoint, k: number): ModelPoint => [
    source[0] + dir[0] * k,
    source[1] + dir[1] * k,
    source[2] + dir[2] * k,
  ];
  return [a(base.o, base.n, -arm), a(base.o, base.n, arm), base.o, a(base.o, base.e, -arm), a(base.o, base.e, arm)];
}

function stackIndex(lons: Record<string, number>, threshold: number): Record<string, number> {
  const ids = Object.keys(lons).sort((a, b) => (lons[a] ?? 0) - (lons[b] ?? 0));
  const out: Record<string, number> = {};
  if (ids.length === 0) return out;
  let start = 0;
  let widest = -1;
  const posMod = (a: number, b: number) => ((a % b) + b) % b;
  for (let k = 0; k < ids.length; k += 1) {
    const current = lons[ids[k]!] ?? 0;
    const previous = lons[ids[(k - 1 + ids.length) % ids.length]!] ?? 0;
    const gap = ids.length === 1 ? 360 : posMod(current - previous, 360);
    if (gap > widest) {
      widest = gap;
      start = k;
    }
  }
  let level = 0;
  for (let k = 0; k < ids.length; k += 1) {
    const id = ids[(start + k) % ids.length]!;
    if (k > 0) {
      const previous = ids[(start + k - 1) % ids.length]!;
      const diff = posMod((lons[id] ?? 0) - (lons[previous] ?? 0), 360);
      level = diff < threshold ? level + 1 : 0;
    }
    out[id] = level;
  }
  return out;
}

function slerp(a: ModelPoint, b: ModelPoint, t: number): ModelPoint {
  const d = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
  const w = Math.acos(d);
  if (w < 1e-6) return a;
  const sa = Math.sin((1 - t) * w) / Math.sin(w);
  const sb = Math.sin(t * w) / Math.sin(w);
  return [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb];
}

interface ChartLayer {
  group: Group;
  key: string;
}

const POINTS_VERTEX = /* glsl */ `
  attribute float sizeKm;
  attribute vec3 color;
  uniform float pxScale;
  varying vec3 vColor;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float radiusUnits = sizeKm / ${DOT_CORE.toFixed(3)} * ${UNITS_PER_KM.toFixed(4)};
    gl_PointSize = max(2.0 * radiusUnits * pxScale / max(-mv.z, 0.0001), 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const POINTS_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
    float core = smoothstep(${DOT_CORE.toFixed(3)} + 0.03, ${DOT_CORE.toFixed(3)} - 0.03, d);
    float halo = smoothstep(1.0, 0.0, d) * 0.35;
    float a = max(core, halo * (1.0 - core));
    gl_FragColor = vec4(vColor, a);
  }
`;

export class ChartLayers {
  readonly group = new Group();
  private readonly layers = new Map<string, ChartLayer>();
  private readonly lineMaterial = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  private readonly pointMaterial: ShaderMaterial;
  private readonly labelCache = new Map<string, CSS2DObject>();

  constructor() {
    this.group.name = "chart-layers";
    this.pointMaterial = new ShaderMaterial({
      uniforms: { pxScale: { value: 500 } },
      vertexShader: POINTS_VERTEX,
      fragmentShader: POINTS_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
  }

  /** Escala en píxeles de los puntos con la cámara orbital actual. */
  updateCamera(camera: PerspectiveCamera, heightPx: number): void {
    const fov = (camera.fov * Math.PI) / 180;
    this.pointMaterial.uniforms.pxScale!.value = heightPx / (2 * Math.tan(fov / 2));
  }

  private setOpen(label: string, shown: boolean, key: string, build: () => Definition): void {
    let layer = this.layers.get(label);
    if (!layer) {
      const group = new Group();
      group.name = label;
      this.group.add(group);
      layer = { group, key: "" };
      this.layers.set(label, layer);
    }
    layer.group.visible = shown;
    if (!shown || layer.key === key) return;
    layer.key = key;
    // Vaciar hijos y devolver al pool las etiquetas CSS2D.
    for (const child of [...layer.group.children]) {
      layer.group.remove(child);
      if (child instanceof CSS2DObject) {
        const labelKey = child;
        this.labelCache.set(labelKey.element.dataset.key ?? "", labelKey);
        labelKey.element.style.display = "none";
      } else {
        (child as LineSegments | Points).geometry?.dispose();
      }
    }
    const data = build();
    if (data.lineList?.length) {
      const positions: number[] = [];
      const colors: number[] = [];
      for (const batch of data.lineList) {
        const { r, g, b } = batch.color;
        for (const timeline of batch.lineList) {
          for (let i = 1; i < timeline.length; i += 1) {
            const a = aThree(timeline[i - 1]!);
            const e = aThree(timeline[i]!);
            positions.push(a.x, a.y, a.z, e.x, e.y, e.z);
            colors.push(r, g, b, r, g, b);
          }
        }
      }
      if (positions.length) {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        const lineList = new LineSegments(geometry, this.lineMaterial);
        lineList.frustumCulled = false;
        lineList.renderOrder = 6;
        layer.group.add(lineList);
      }
    }
    if (data.points?.length) {
      const positions: number[] = [];
      const colors: number[] = [];
      const sizes: number[] = [];
      for (const point of data.points) {
        const v = aThree(point.pos);
        positions.push(v.x, v.y, v.z);
        colors.push(point.color.r, point.color.g, point.color.b);
        sizes.push(point.radiusKm);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
      geometry.setAttribute("sizeKm", new Float32BufferAttribute(sizes, 1));
      const points = new Points(geometry, this.pointMaterial);
      points.frustumCulled = false;
      points.renderOrder = 7;
      layer.group.add(points);
    }
    for (const labelKey of data.labelList ?? []) {
      const labelCacheKey = `${label}|${labelKey.text}|${labelKey.pos.join(",")}`;
      let object = this.labelCache.get(labelCacheKey);
      if (!object) {
        const wrapper = document.createElement("div");
        wrapper.className = "chart-label";
        const span = document.createElement("span");
        span.textContent = labelKey.text;
        wrapper.append(span);
        wrapper.dataset.key = labelCacheKey;
        object = new CSS2DObject(wrapper);
        this.labelCache.set(labelCacheKey, object);
      }
      const wrapper = object.element;
      wrapper.style.color = labelKey.color.getStyle();
      wrapper.style.fontSize = `${labelKey.size}px`;
      const span = wrapper.firstElementChild as HTMLElement | null;
      if (span) span.style.transform = `translateY(${-labelKey.rise}px)`;
      wrapper.style.display = "";
      object.position.copy(aThree(labelKey.pos));
      layer.group.add(object);
    }
  }

  refresh(e: SimState): void {
    const chart = e.chart;
    const jdTT = chart?.jd_tt ?? Number.NaN;
    const active =
      e.ChartMode && !e.WalkMode && chart !== null && Number.isFinite(jdTT) && jdTT >= JD_MIN && jdTT <= JD_MAX;
    if (!active || !chart) {
      for (const layer of this.layers.values()) layer.group.visible = false;
      return;
    }
    const shape = e.WorldShape;
    const rot = e.derived.EarthRotAngle;
    const domeSize = e.DomeSize;
    const domeHeight = e.DomeHeight;
    const eps = chart.eps || 23.44;
    const placeLat = chart.lat ?? e.ObserverLat;
    const placeLon = chart.lon ?? e.ObserverLong;
    const key = [
      e.ChartProfileId,
      jdTT,
      placeLat,
      placeLon,
      shape,
      rot,
      domeSize,
      domeHeight,
      e.ShowPlanets,
      e.ShowZodiac,
      e.ShowCatalogStars,
      e.catalogStars.length,
    ].join("|");
    const toScene = (ll: LatLng): ModelPoint => scenePos(shape, ll, domeSize, domeHeight, rot);
    const place = latLngToScene(shape, RADIUS_FE, placeLat, placeLon);

    this.setOpen("chart_place", true, key, () => {
      const base = surfaceBasis(shape, placeLat, placeLon);
      const ring: ModelPoint[] = [];
      for (let i = 0; i <= 72; i += 1) {
        const a = (5 * i * Math.PI) / 180;
        ring.push([
          base.o[0] + base.n[0] * 600 * Math.cos(a) + base.e[0] * 600 * Math.sin(a),
          base.o[1] + base.n[1] * 600 * Math.cos(a) + base.e[1] * 600 * Math.sin(a),
          base.o[2] + base.n[2] * 600 * Math.cos(a) + base.e[2] * 600 * Math.sin(a),
        ]);
      }
      const up: ModelPoint = shape === "sphere" ? ((): ModelPoint => {
        const l = Math.hypot(base.o[0], base.o[1], base.o[2]) || 1;
        return [base.o[0] / l, base.o[1] / l, base.o[2] / l];
      })() : [0, 0, 1];
      const total = (p: ModelPoint, d: ModelPoint, k: number): ModelPoint => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
      return {
        lineList: [
          {
            lineList: liftUp(
              [
                ring,
                [total(base.o, base.n, -900), total(base.o, base.n, 900)],
                [total(base.o, base.e, -900), total(base.o, base.e, 900)],
              ],
              shape,
            ),
            color: PLACE,
          },
          { lineList: [[base.o, total(base.o, up, 2500)]], color: PLACE },
        ],
      };
    });

    const bodies = chart.bodies;
    const bodyLatLngs: Record<string, LatLng> = {};
    for (const id of Object.keys(bodies)) {
      const b = bodies[id] as ChartBody;
      bodyLatLngs[id] = eclipticToSim(b.lon, b.lat, eps);
    }

    this.setOpen("chart_bodies", e.ShowPlanets, key, () => {
      const points: SkyPoint[] = [];
      const labelList: SkyLabel[] = [];
      const lons: Record<string, number> = {};
      for (const id of Object.keys(bodies)) lons[id] = bodies[id]?.lon ?? 0;
      const stack = stackIndex(lons, LABEL_STACK_DEG);
      for (const id of Object.keys(bodyLatLngs)) {
        const p = toScene(bodyLatLngs[id]!);
        const color = BODY_COLORS[id] ?? new Color(1, 1, 1);
        points.push({ pos: p, radiusKm: BODY_KM, color });
        labelList.push({
          pos: p,
          text: BODY_GLYPHS[id] ?? id.slice(0, 2).toUpperCase(),
          color,
          rise: 40 + LABEL_STEP_PX * (stack[id] ?? 0),
          size: 40,
        });
      }
      return { points, labelList };
    });

    this.setOpen("chart_subpoints", e.ShowPlanets, key, () => {
      const batches: Batch[] = [];
      for (const id of Object.keys(bodyLatLngs)) {
        const ll = bodyLatLngs[id]!;
        const sub = bodySubPoint(ll, rot);
        const floorValue = latLngToScene(shape, RADIUS_FE, sub.lat, sub.lng);
        const color = BODY_COLORS[id] ?? new Color(1, 1, 1);
        batches.push({ lineList: [[toScene(ll), floorValue]], color: color.clone().multiplyScalar(0.6) });
        const base = surfaceBasis(shape, sub.lat, sub.lng);
        batches.push({ lineList: liftUp([cross(base, 250)], shape), color });
      }
      return { lineList: batches };
    });

    this.setOpen("chart_zodiac", e.ShowZodiac, key, () => {
      const batches: Batch[] = [];
      for (const beta of [0, ZODIAC_HALF, -ZODIAC_HALF]) {
        const timeline: ModelPoint[] = eclipticBand(eps, beta, BAND_SAMPLES).map((ll) => toScene(ll));
        timeline.push(timeline[0]!);
        batches.push({ lineList: split(timeline), color: beta === 0 ? ZODIAC : ZODIAC_EDGE.clone().multiplyScalar(0.45) });
      }
      const ticks: ModelPoint[][] = [];
      const labelList: SkyLabel[] = [];
      for (let s = 0; s < 12; s += 1) {
        const tick: ModelPoint[] = [];
        for (let b = -ZODIAC_HALF; b <= ZODIAC_HALF + 1e-9; b += 2) {
          tick.push(toScene(eclipticToSim(30 * s, b, eps)));
        }
        ticks.push(...split(tick));
        labelList.push({
          pos: toScene(eclipticToSim(30 * s + 15, 0, eps)),
          text: SIGN_GLYPHS[s] ?? "",
          color: ZODIAC,
          rise: 0,
          size: 40,
        });
      }
      batches.push({ lineList: ticks, color: ZODIAC });
      return { lineList: batches, labelList };
    });

    this.setOpen("chart_stars", e.ShowCatalogStars, key, () => {
      const conj = new Set<string>();
      for (const hit of chart.fixed_stars ?? []) if (hit.star) conj.add(hit.star);
      const points: SkyPoint[] = [];
      const labelList: SkyLabel[] = [];
      for (const starDir of e.catalogStars as FixedStar[]) {
        const eq = equatorialOfDate(starDir, jdTT);
        const p = toScene(toSimCelest(eq.ra, eq.dec));
        const named = String(starDir.name ?? "");
        if (named && conj.has(named)) {
          points.push({ pos: p, radiusKm: STAR_BRIGHT_KM * 1.3, color: STAR_CONJ });
          if ((starDir.mag ?? 9) <= STAR_LABEL_MAX_MAG) {
            labelList.push({ pos: p, text: named, color: STAR_CONJ_LABEL, rise: -30, size: 26 });
          }
        } else {
          const k = clamp(((starDir.mag ?? 9) + 1.5) / 6, 0, 1);
          points.push({
            pos: p,
            radiusKm: STAR_BRIGHT_KM + (STAR_FAINT_KM - STAR_BRIGHT_KM) * Math.sqrt(k),
            color: STAR.clone().multiplyScalar(1 - 0.45 * k),
          });
        }
      }
      return { points, labelList };
    });

    this.setOpen("chart_axes", Boolean(chart.has_time) && chart.asc !== null && chart.mc !== null, key, () => {
      const batches: Batch[] = [];
      const labelList: SkyLabel[] = [];
      const asc = chart.asc ?? 0;
      const mc = chart.mc ?? 0;
      const ends: Array<[string, number, Color]> = [
        ["AC", asc, AXIS_AC],
        ["DC", asc + 180, AXIS_AC],
        ["MC", mc, AXIS_MC],
        ["IC", mc + 180, AXIS_MC],
      ];
      for (const [text, lon, color] of ends) {
        const p = toScene(eclipticToSim(lon, 0, eps));
        batches.push({ lineList: [[place, p]], color: color.clone().multiplyScalar(0.8) });
        labelList.push({ pos: p, text, color, rise: -30, size: 26 });
      }
      return { lineList: batches, labelList };
    });

    const hover = e.chartHover;
    const aId = hover?.a ?? "";
    const bId = hover?.b ?? "";
    const activeHover = Boolean(hover && bodyLatLngs[aId] && bodyLatLngs[bId]);
    this.setOpen(
      "chart_aspect",
      e.ShowPlanets && activeHover,
      `${key}|${hover?.a ?? ""}|${hover?.b ?? ""}|${hover?.kind ?? ""}`,
      () => {
        const a = bodyLatLngs[aId]!;
        const b = bodyLatLngs[bId]!;
        const va = latLngToCoord(a.lat, a.lng, 1) as ModelPoint;
        const vb = latLngToCoord(b.lat, b.lng, 1) as ModelPoint;
        const lineList: ModelPoint[][] = [];
        for (const d of [-ARC_WIDTH_DEG, 0, ARC_WIDTH_DEG]) {
          const timeline: ModelPoint[] = [];
          for (let i = 0; i <= ARC_SAMPLES; i += 1) {
            const v = slerp(va, vb, i / ARC_SAMPLES);
            const ll = coordToLatLng(v);
            ll.lat = clamp(ll.lat + d, -90, 90);
            timeline.push(toScene(ll));
          }
          lineList.push(...split(timeline));
        }
        const color = lightenedColor(ASPECT_COLORS[hover?.kind ?? ""] ?? new Color(0.6, 0.6, 0.6), 0.25);
        return { lineList: [{ lineList, color }] };
      },
    );
  }

  dispose(): void {
    for (const layer of this.layers.values()) {
      layer.group.traverse((obj) => {
        const withGeo = obj as unknown as { geometry?: { dispose: () => void } };
        withGeo.geometry?.dispose();
      });
      this.group.remove(layer.group);
    }
    this.layers.clear();
    for (const labelKey of this.labelCache.values()) labelKey.element.remove();
    this.labelCache.clear();
    this.lineMaterial.dispose();
    this.pointMaterial.dispose();
  }
}
