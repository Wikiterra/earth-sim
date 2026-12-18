/**
 * capas-carta.ts — capas 3D del modo Carta: lugar de nacimiento, cuerpos,
 * subpuntos, zodiaco, estrellas del catálogo, ejes AC/MC y arco del aspecto
 * bajo el puntero.
 *
 * Port de `earth-sim-godot/world/chart_layers.gd`: la geometría sale de
 * `core/cielo-carta.ts` y `core/natal.ts`; aquí se decide qué se ve, de qué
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
} from "../core/cielo-carta";
import { surfaceBasis, type BaseTangente } from "../core/diagrama";
import { latLngToScene, type Forma, type Punto } from "../core/geometria-mundo";
import { ecuatorialDeFecha, type CuerpoCarta, type EstrellaFija } from "../core/natal";
import type { Estado } from "../sim/estado";
import { UNIDADES_POR_KM, aThree } from "./espacio";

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

interface Lote {
  lineas: Punto[][];
  color: Color;
}

interface PuntoCielo {
  pos: Punto;
  radioKm: number;
  color: Color;
}

interface Etiqueta {
  pos: Punto;
  texto: string;
  color: Color;
  rise: number;
  size: number;
}

interface Definicion {
  lineas?: Lote[];
  puntos?: PuntoCielo[];
  etiquetas?: Etiqueta[];
}

const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

function colorAclarado(color: Color, k: number): Color {
  return color.clone().lerp(new Color(1, 1, 1), k);
}

function dividir(linea: Punto[]): Punto[][] {
  const piezas: Punto[][] = [];
  let pieza: Punto[] = [];
  for (const p of linea) {
    const q = pieza[pieza.length - 1];
    if (q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > JUMP_KM) {
      if (pieza.length > 1) piezas.push(pieza);
      pieza = [];
    }
    pieza.push(p);
  }
  if (pieza.length > 1) piezas.push(pieza);
  return piezas;
}

function liftar(lineas: Punto[][], shape: Forma): Punto[][] {
  const k = (RADIUS_FE + LIFT_KM) / RADIUS_FE;
  return lineas.map((linea) =>
    linea.map((p) => (shape === "sphere" ? ([p[0] * k, p[1] * k, p[2] * k] as Punto) : ([p[0], p[1], p[2] + LIFT_KM] as Punto))),
  );
}

function cruz(base: BaseTangente, arm: number): Punto[] {
  const a = (origen: Punto, dir: Punto, k: number): Punto => [
    origen[0] + dir[0] * k,
    origen[1] + dir[1] * k,
    origen[2] + dir[2] * k,
  ];
  return [a(base.o, base.n, -arm), a(base.o, base.n, arm), base.o, a(base.o, base.e, -arm), a(base.o, base.e, arm)];
}

function stackIndex(lons: Record<string, number>, umbral: number): Record<string, number> {
  const ids = Object.keys(lons).sort((a, b) => (lons[a] ?? 0) - (lons[b] ?? 0));
  const out: Record<string, number> = {};
  if (ids.length === 0) return out;
  let start = 0;
  let widest = -1;
  const posMod = (a: number, b: number) => ((a % b) + b) % b;
  for (let k = 0; k < ids.length; k += 1) {
    const actual = lons[ids[k]!] ?? 0;
    const previo = lons[ids[(k - 1 + ids.length) % ids.length]!] ?? 0;
    const gap = ids.length === 1 ? 360 : posMod(actual - previo, 360);
    if (gap > widest) {
      widest = gap;
      start = k;
    }
  }
  let nivel = 0;
  for (let k = 0; k < ids.length; k += 1) {
    const id = ids[(start + k) % ids.length]!;
    if (k > 0) {
      const previo = ids[(start + k - 1) % ids.length]!;
      const diff = posMod((lons[id] ?? 0) - (lons[previo] ?? 0), 360);
      nivel = diff < umbral ? nivel + 1 : 0;
    }
    out[id] = nivel;
  }
  return out;
}

function slerp(a: Punto, b: Punto, t: number): Punto {
  const d = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
  const w = Math.acos(d);
  if (w < 1e-6) return a;
  const sa = Math.sin((1 - t) * w) / Math.sin(w);
  const sb = Math.sin(t * w) / Math.sin(w);
  return [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb];
}

interface CapaCarta {
  grupo: Group;
  clave: string;
}

const VERTEX_PUNTOS = /* glsl */ `
  attribute float sizeKm;
  attribute vec3 color;
  uniform float escalaPx;
  varying vec3 vColor;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float radioUnidades = sizeKm / ${DOT_CORE.toFixed(3)} * ${UNIDADES_POR_KM.toFixed(4)};
    gl_PointSize = max(2.0 * radioUnidades * escalaPx / max(-mv.z, 0.0001), 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT_PUNTOS = /* glsl */ `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
    float nucleo = smoothstep(${DOT_CORE.toFixed(3)} + 0.03, ${DOT_CORE.toFixed(3)} - 0.03, d);
    float halo = smoothstep(1.0, 0.0, d) * 0.35;
    float a = max(nucleo, halo * (1.0 - nucleo));
    gl_FragColor = vec4(vColor, a);
  }
`;

export class CapasCarta {
  readonly grupo = new Group();
  private readonly capas = new Map<string, CapaCarta>();
  private readonly materialLineas = new LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  private readonly materialPuntos: ShaderMaterial;
  private readonly cacheEtiquetas = new Map<string, CSS2DObject>();

  constructor() {
    this.grupo.name = "capas-carta";
    this.materialPuntos = new ShaderMaterial({
      uniforms: { escalaPx: { value: 500 } },
      vertexShader: VERTEX_PUNTOS,
      fragmentShader: FRAGMENT_PUNTOS,
      transparent: true,
      depthWrite: false,
    });
  }

  /** Escala en píxeles de los puntos con la cámara orbital actual. */
  actualizarCamara(camara: PerspectiveCamera, altoPx: number): void {
    const fov = (camara.fov * Math.PI) / 180;
    this.materialPuntos.uniforms.escalaPx!.value = altoPx / (2 * Math.tan(fov / 2));
  }

  private poner(nombre: string, visible: boolean, clave: string, construir: () => Definicion): void {
    let capa = this.capas.get(nombre);
    if (!capa) {
      const grupo = new Group();
      grupo.name = nombre;
      this.grupo.add(grupo);
      capa = { grupo, clave: "" };
      this.capas.set(nombre, capa);
    }
    capa.grupo.visible = visible;
    if (!visible || capa.clave === clave) return;
    capa.clave = clave;
    // Vaciar hijos y devolver al pool las etiquetas CSS2D.
    for (const hijo of [...capa.grupo.children]) {
      capa.grupo.remove(hijo);
      if (hijo instanceof CSS2DObject) {
        const etiqueta = hijo;
        this.cacheEtiquetas.set(etiqueta.element.dataset.clave ?? "", etiqueta);
        etiqueta.element.style.display = "none";
      } else {
        (hijo as LineSegments | Points).geometry?.dispose();
      }
    }
    const datos = construir();
    if (datos.lineas?.length) {
      const posiciones: number[] = [];
      const colores: number[] = [];
      for (const lote of datos.lineas) {
        const { r, g, b } = lote.color;
        for (const linea of lote.lineas) {
          for (let i = 1; i < linea.length; i += 1) {
            const a = aThree(linea[i - 1]!);
            const e = aThree(linea[i]!);
            posiciones.push(a.x, a.y, a.z, e.x, e.y, e.z);
            colores.push(r, g, b, r, g, b);
          }
        }
      }
      if (posiciones.length) {
        const geometria = new BufferGeometry();
        geometria.setAttribute("position", new Float32BufferAttribute(posiciones, 3));
        geometria.setAttribute("color", new Float32BufferAttribute(colores, 3));
        const lineas = new LineSegments(geometria, this.materialLineas);
        lineas.frustumCulled = false;
        lineas.renderOrder = 6;
        capa.grupo.add(lineas);
      }
    }
    if (datos.puntos?.length) {
      const posiciones: number[] = [];
      const colores: number[] = [];
      const tamanos: number[] = [];
      for (const punto of datos.puntos) {
        const v = aThree(punto.pos);
        posiciones.push(v.x, v.y, v.z);
        colores.push(punto.color.r, punto.color.g, punto.color.b);
        tamanos.push(punto.radioKm);
      }
      const geometria = new BufferGeometry();
      geometria.setAttribute("position", new Float32BufferAttribute(posiciones, 3));
      geometria.setAttribute("color", new Float32BufferAttribute(colores, 3));
      geometria.setAttribute("sizeKm", new Float32BufferAttribute(tamanos, 1));
      const puntos = new Points(geometria, this.materialPuntos);
      puntos.frustumCulled = false;
      puntos.renderOrder = 7;
      capa.grupo.add(puntos);
    }
    for (const etiqueta of datos.etiquetas ?? []) {
      const claveEtiq = `${nombre}|${etiqueta.texto}|${etiqueta.pos.join(",")}`;
      let objeto = this.cacheEtiquetas.get(claveEtiq);
      if (!objeto) {
        const wrapper = document.createElement("div");
        wrapper.className = "etiqueta-carta";
        const span = document.createElement("span");
        span.textContent = etiqueta.texto;
        wrapper.append(span);
        wrapper.dataset.clave = claveEtiq;
        objeto = new CSS2DObject(wrapper);
        this.cacheEtiquetas.set(claveEtiq, objeto);
      }
      const wrapper = objeto.element;
      wrapper.style.color = etiqueta.color.getStyle();
      wrapper.style.fontSize = `${etiqueta.size}px`;
      const span = wrapper.firstElementChild as HTMLElement | null;
      if (span) span.style.transform = `translateY(${-etiqueta.rise}px)`;
      wrapper.style.display = "";
      objeto.position.copy(aThree(etiqueta.pos));
      capa.grupo.add(objeto);
    }
  }

  actualizar(e: Estado): void {
    const chart = e.chart;
    const jdTT = chart?.jd_tt ?? Number.NaN;
    const activo =
      e.ChartMode && !e.WalkMode && chart !== null && Number.isFinite(jdTT) && jdTT >= JD_MIN && jdTT <= JD_MAX;
    if (!activo || !chart) {
      for (const capa of this.capas.values()) capa.grupo.visible = false;
      return;
    }
    const shape = e.WorldShape;
    const rot = e.derived.EarthRotAngle;
    const domeSize = e.DomeSize;
    const domeHeight = e.DomeHeight;
    const eps = chart.eps || 23.44;
    const placeLat = chart.lat ?? e.ObserverLat;
    const placeLon = chart.lon ?? e.ObserverLong;
    const clave = [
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
      e.estrellasCatalogo.length,
    ].join("|");
    const aEscena = (ll: LatLng): Punto => scenePos(shape, ll, domeSize, domeHeight, rot);
    const lugar = latLngToScene(shape, RADIUS_FE, placeLat, placeLon);

    this.poner("chart_place", true, clave, () => {
      const base = surfaceBasis(shape, placeLat, placeLon);
      const anillo: Punto[] = [];
      for (let i = 0; i <= 72; i += 1) {
        const a = (5 * i * Math.PI) / 180;
        anillo.push([
          base.o[0] + base.n[0] * 600 * Math.cos(a) + base.e[0] * 600 * Math.sin(a),
          base.o[1] + base.n[1] * 600 * Math.cos(a) + base.e[1] * 600 * Math.sin(a),
          base.o[2] + base.n[2] * 600 * Math.cos(a) + base.e[2] * 600 * Math.sin(a),
        ]);
      }
      const arriba: Punto = shape === "sphere" ? ((): Punto => {
        const l = Math.hypot(base.o[0], base.o[1], base.o[2]) || 1;
        return [base.o[0] / l, base.o[1] / l, base.o[2] / l];
      })() : [0, 0, 1];
      const suma = (p: Punto, d: Punto, k: number): Punto => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
      return {
        lineas: [
          {
            lineas: liftar(
              [
                anillo,
                [suma(base.o, base.n, -900), suma(base.o, base.n, 900)],
                [suma(base.o, base.e, -900), suma(base.o, base.e, 900)],
              ],
              shape,
            ),
            color: PLACE,
          },
          { lineas: [[base.o, suma(base.o, arriba, 2500)]], color: PLACE },
        ],
      };
    });

    const cuerpos = chart.bodies;
    const llCuerpos: Record<string, LatLng> = {};
    for (const id of Object.keys(cuerpos)) {
      const b = cuerpos[id] as CuerpoCarta;
      llCuerpos[id] = eclipticToSim(b.lon, b.lat, eps);
    }

    this.poner("chart_bodies", e.ShowPlanets, clave, () => {
      const puntos: PuntoCielo[] = [];
      const etiquetas: Etiqueta[] = [];
      const lons: Record<string, number> = {};
      for (const id of Object.keys(cuerpos)) lons[id] = cuerpos[id]?.lon ?? 0;
      const stack = stackIndex(lons, LABEL_STACK_DEG);
      for (const id of Object.keys(llCuerpos)) {
        const p = aEscena(llCuerpos[id]!);
        const color = BODY_COLORS[id] ?? new Color(1, 1, 1);
        puntos.push({ pos: p, radioKm: BODY_KM, color });
        etiquetas.push({
          pos: p,
          texto: BODY_GLYPHS[id] ?? id.slice(0, 2).toUpperCase(),
          color,
          rise: 40 + LABEL_STEP_PX * (stack[id] ?? 0),
          size: 40,
        });
      }
      return { puntos, etiquetas };
    });

    this.poner("chart_subpoints", e.ShowPlanets, clave, () => {
      const lotes: Lote[] = [];
      for (const id of Object.keys(llCuerpos)) {
        const ll = llCuerpos[id]!;
        const sub = bodySubPoint(ll, rot);
        const suelo = latLngToScene(shape, RADIUS_FE, sub.lat, sub.lng);
        const color = BODY_COLORS[id] ?? new Color(1, 1, 1);
        lotes.push({ lineas: [[aEscena(ll), suelo]], color: color.clone().multiplyScalar(0.6) });
        const base = surfaceBasis(shape, sub.lat, sub.lng);
        lotes.push({ lineas: liftar([cruz(base, 250)], shape), color });
      }
      return { lineas: lotes };
    });

    this.poner("chart_zodiac", e.ShowZodiac, clave, () => {
      const lotes: Lote[] = [];
      for (const beta of [0, ZODIAC_HALF, -ZODIAC_HALF]) {
        const linea: Punto[] = eclipticBand(eps, beta, BAND_SAMPLES).map((ll) => aEscena(ll));
        linea.push(linea[0]!);
        lotes.push({ lineas: dividir(linea), color: beta === 0 ? ZODIAC : ZODIAC_EDGE.clone().multiplyScalar(0.45) });
      }
      const ticks: Punto[][] = [];
      const etiquetas: Etiqueta[] = [];
      for (let s = 0; s < 12; s += 1) {
        const tick: Punto[] = [];
        for (let b = -ZODIAC_HALF; b <= ZODIAC_HALF + 1e-9; b += 2) {
          tick.push(aEscena(eclipticToSim(30 * s, b, eps)));
        }
        ticks.push(...dividir(tick));
        etiquetas.push({
          pos: aEscena(eclipticToSim(30 * s + 15, 0, eps)),
          texto: SIGN_GLYPHS[s] ?? "",
          color: ZODIAC,
          rise: 0,
          size: 40,
        });
      }
      lotes.push({ lineas: ticks, color: ZODIAC });
      return { lineas: lotes, etiquetas };
    });

    this.poner("chart_stars", e.ShowCatalogStars, clave, () => {
      const conj = new Set<string>();
      for (const hit of chart.fixed_stars ?? []) if (hit.star) conj.add(hit.star);
      const puntos: PuntoCielo[] = [];
      const etiquetas: Etiqueta[] = [];
      for (const estrella of e.estrellasCatalogo as EstrellaFija[]) {
        const eq = ecuatorialDeFecha(estrella, jdTT);
        const p = aEscena(toSimCelest(eq.ra, eq.dec));
        const named = String(estrella.name ?? "");
        if (named && conj.has(named)) {
          puntos.push({ pos: p, radioKm: STAR_BRIGHT_KM * 1.3, color: STAR_CONJ });
          if ((estrella.mag ?? 9) <= STAR_LABEL_MAX_MAG) {
            etiquetas.push({ pos: p, texto: named, color: STAR_CONJ_LABEL, rise: -30, size: 26 });
          }
        } else {
          const k = clamp(((estrella.mag ?? 9) + 1.5) / 6, 0, 1);
          puntos.push({
            pos: p,
            radioKm: STAR_BRIGHT_KM + (STAR_FAINT_KM - STAR_BRIGHT_KM) * Math.sqrt(k),
            color: STAR.clone().multiplyScalar(1 - 0.45 * k),
          });
        }
      }
      return { puntos, etiquetas };
    });

    this.poner("chart_axes", Boolean(chart.has_time) && chart.asc !== null && chart.mc !== null, clave, () => {
      const lotes: Lote[] = [];
      const etiquetas: Etiqueta[] = [];
      const asc = chart.asc ?? 0;
      const mc = chart.mc ?? 0;
      const extremos: Array<[string, number, Color]> = [
        ["AC", asc, AXIS_AC],
        ["DC", asc + 180, AXIS_AC],
        ["MC", mc, AXIS_MC],
        ["IC", mc + 180, AXIS_MC],
      ];
      for (const [texto, lon, color] of extremos) {
        const p = aEscena(eclipticToSim(lon, 0, eps));
        lotes.push({ lineas: [[lugar, p]], color: color.clone().multiplyScalar(0.8) });
        etiquetas.push({ pos: p, texto, color, rise: -30, size: 26 });
      }
      return { lineas: lotes, etiquetas };
    });

    const hover = e.chartHover;
    const aId = hover?.a ?? "";
    const bId = hover?.b ?? "";
    const hoverActivo = Boolean(hover && llCuerpos[aId] && llCuerpos[bId]);
    this.poner(
      "chart_aspect",
      e.ShowPlanets && hoverActivo,
      `${clave}|${hover?.a ?? ""}|${hover?.b ?? ""}|${hover?.kind ?? ""}`,
      () => {
        const a = llCuerpos[aId]!;
        const b = llCuerpos[bId]!;
        const va = latLngToCoord(a.lat, a.lng, 1) as Punto;
        const vb = latLngToCoord(b.lat, b.lng, 1) as Punto;
        const lineas: Punto[][] = [];
        for (const d of [-ARC_WIDTH_DEG, 0, ARC_WIDTH_DEG]) {
          const linea: Punto[] = [];
          for (let i = 0; i <= ARC_SAMPLES; i += 1) {
            const v = slerp(va, vb, i / ARC_SAMPLES);
            const ll = coordToLatLng(v);
            ll.lat = clamp(ll.lat + d, -90, 90);
            linea.push(aEscena(ll));
          }
          lineas.push(...dividir(linea));
        }
        const color = colorAclarado(ASPECT_COLORS[hover?.kind ?? ""] ?? new Color(0.6, 0.6, 0.6), 0.25);
        return { lineas: [{ lineas, color }] };
      },
    );
  }

  dispose(): void {
    for (const capa of this.capas.values()) {
      capa.grupo.traverse((obj) => {
        const conGeo = obj as unknown as { geometry?: { dispose: () => void } };
        conGeo.geometry?.dispose();
      });
      this.grupo.remove(capa.grupo);
    }
    this.capas.clear();
    for (const etiqueta of this.cacheEtiquetas.values()) etiqueta.element.remove();
    this.cacheEtiquetas.clear();
    this.materialLineas.dispose();
    this.materialPuntos.dispose();
  }
}
