/**
 * sky.ts — lo que rodea a la superficie: mapa, rejilla, domo, estrellas y los
 * discos de sol y luna.
 *
 * El mapa es el SVG equirectangular de Godot (4096×2048, océano y tierra con los
 * colores que asume el shader): se rasteriza en un canvas y se usa como textura,
 * así no hay que versionar un PNG de varios MB.
 */

import type { Texture } from "three";
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { TorusGeometry, RingGeometry, MeshBasicMaterial } from "three";
import { paintCarto, paintMap, type MapStyle } from "../core/map-paint";
import { TILE_PX, tileBlock, tileX, tileY } from "../core/tiles";
import { fetchBlock } from "./elevation-tiles";
import { cloudCover } from "../core/clouds";
import { fetchPacked, loadTerrain, tilesAround, type Terrain } from "../core/terrain";
import { latLngToScene, type Shape } from "../core/world-geometry";
import { aThree, UNITS_PER_KM } from "./space";

/** Lienzo del mapa ya rasterizado, para consultar mar o tierra (y el color). */
let mapCanvas: HTMLCanvasElement | null = null;

/** Textura equirectangular a partir del SVG del mapa (sin PNG versionado). */
export async function loadMap(url = "earth_map.svg", width = 2048): Promise<Texture> {
  const image = new Image();
  image.src = url;
  await image.decode();

  const high = Math.max(1, Math.round((width * image.naturalHeight) / image.naturalWidth));
  const canvasHost = document.createElement("canvas");
  canvasHost.width = width;
  canvasHost.height = high;
  const ctx = canvasHost.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("sin contexto 2D para el mapa");
  ctx.drawImage(image, 0, 0, width, high);
  mapCanvas = canvasHost;

  const texture = new CanvasTexture(canvasHost);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  // v = 0 es el norte en la malla y en el shader (lat = (0.5 - v)·π): la textura
  // tiene que entrar sin el volteo vertical por defecto de three, o el mapa sale
  // boca abajo (Antártida arriba).
  texture.flipY = false;
  return texture;
}

/** Alcance del detalle alrededor del personaje: lo que dibuja el paisaje. */
const DETAIL_REACH_DEG = 3.5;

let terrain: Terrain | null = null;

export const currentTerrain = () => terrain;
/** Cambia cuando entra un mosaico de detalle: quien muestrea tiene que repetir. */
let detailVersion = 0;
export const terrainVersion = () => detailVersion;

let detailIndex: Promise<Set<string>> | null = null;
const requested = new Set<string>();

/** Baja los mosaicos de 9 km de alrededor; devuelve si ha entrado alguno nuevo. */
export async function loadDetail(lat: number, lng: number): Promise<boolean> {
  const target = terrain;
  if (!target) return false;
  const wanted = tilesAround(lat, lng, DETAIL_REACH_DEG).filter((name) => !requested.has(name));
  if (wanted.length === 0) return false;
  for (const name of wanted) requested.add(name);
  detailIndex ??= fetch("terrain/detail/index.json")
    .then((r) => r.json() as Promise<string[]>)
    .then((names) => new Set(names))
    .catch(() => new Set<string>());
  const known = await detailIndex;
  const loaded = await Promise.all(
    wanted
      .filter((name) => known.has(name))
      .map(async (name) => {
        try {
          target.addTile(name, await fetchPacked(`terrain/detail/${name}.dat`));
          return true;
        } catch {
          // Sin red se reintenta la próxima vez; mientras, queda la rejilla general.
          requested.delete(name);
          return false;
        }
      }),
  );
  if (!loaded.includes(true)) return false;
  detailVersion += 1;
  return true;
}

const FINE_ZOOM = 10;
const FINE_SIDE = 5;
let fineKey = "";

/** A pie: elevación de unos 130 m por píxel en un cuadro de unos 170 km. */
export async function loadFine(lat: number, lng: number): Promise<boolean> {
  const target = terrain;
  if (!target) return false;
  // Se vuelve a pedir al cambiar la tesela central.
  const block = tileBlock(lat, lng, FINE_ZOOM, FINE_SIDE);
  const key = `${block.x}/${block.y}`;
  if (key === fineKey) return false;
  fineKey = key;
  let grid: Float32Array;
  try {
    grid = await fetchBlock(block);
  } catch {
    fineKey = "";
    return false;
  }
  if (key !== fineKey) return false;
  const size = block.side * TILE_PX;
  target.setFine((la, lo) => {
    const x = (tileX(lo, FINE_ZOOM) - block.x) * TILE_PX - 0.5;
    const y = (tileY(la, FINE_ZOOM) - block.y) * TILE_PX - 0.5;
    if (x < 0 || y < 0 || x >= size - 1 || y >= size - 1) return undefined;
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const at = (cx: number, cy: number) => grid[cy * size + cx]!;
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * (x - x0);
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * (x - x0);
    return top + (bottom - top) * (y - y0);
  });
  detailVersion += 1;
  return true;
}

/** El mapa ya pintado, para el minimapa. */
export const mapImage = (): HTMLCanvasElement | null => mapCanvas;

/**
 * Carga la elevación y repinta con ella el lienzo del mapa; la textura que lo
 * usa solo tiene que marcarse para subirse otra vez.
 */
export async function loadRelief(url = "terrain/elevation.dat"): Promise<void> {
  terrain = await loadTerrain(url);
}

let realistic: Promise<HTMLImageElement> | null = null;
let borders: Promise<number[][]> | null = null;

/** Repinta el lienzo del mapa en la vista pedida; la textura solo hay que subirla otra vez. */
let cloudSheet: HTMLCanvasElement | null = null;

/** La cobertura de nubes como lámina blanca, al tamaño del planeta. */
function cloudLayer(): HTMLCanvasElement {
  if (cloudSheet) return cloudSheet;
  const sheet = document.createElement("canvas");
  sheet.width = 512;
  sheet.height = 256;
  const ctx = sheet.getContext("2d")!;
  const image = ctx.createImageData(sheet.width, sheet.height);
  for (let y = 0; y < sheet.height; y += 1) {
    for (let x = 0; x < sheet.width; x += 1) {
      const cover = cloudCover(90 - ((y + 0.5) / sheet.height) * 180, ((x + 0.5) / sheet.width) * 360 - 180);
      image.data.set([255, 255, 255, Math.round(cover * 165)], (y * sheet.width + x) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  cloudSheet = sheet;
  return sheet;
}

export async function paintStyle(style: MapStyle, clouds = false): Promise<void> {
  const canvas = mapCanvas;
  const ctx = canvas?.getContext("2d", { willReadFrequently: true });
  if (!canvas || !ctx) return;
  const { width, height } = canvas;
  if (style === "real") {
    realistic ??= (async () => {
      const image = new Image();
      image.src = "terrain/realistic.jpg";
      await image.decode();
      return image;
    })();
    try {
      ctx.drawImage(await realistic, 0, 0, width, height);
      if (clouds) ctx.drawImage(cloudLayer(), 0, 0, width, height);
      return;
    } catch {
      // Sin la imagen queda el mapa pintado por alturas.
      realistic = null;
      if (terrain) ctx.putImageData(new ImageData(paintMap(terrain, width), width, height), 0, 0);
      return;
    }
  }
  const loaded = terrain;
  if (!loaded) return;
  borders ??= fetchPacked("terrain/borders.dat").then((b) => JSON.parse(new TextDecoder().decode(b)) as number[][]);
  const lines = await borders.catch(() => {
    borders = null;
    return [] as number[][];
  });
  ctx.putImageData(new ImageData(paintCarto(loaded, width), width, height), 0, 0);
  ctx.strokeStyle = "rgb(150 128 150)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const line of lines) {
    for (let i = 0; i < line.length; i += 2) {
      const x = ((line[i]! / 20 + 180) * width) / 360;
      const y = ((90 - line[i + 1]! / 20) * height) / 180;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
}

/** ¿Es agua el punto geográfico? (sin elevación aún: el azul del mapa). */
export function isWaterAt(lat: number, lng: number): boolean {
  if (terrain) return !terrain.isLand(lat, lng);
  const canvasHost = mapCanvas;
  if (!canvasHost) return false;
  const ctx = canvasHost.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const u = Math.min(Math.max((lng + 180) / 360, 0), 0.999999);
  const v = Math.min(Math.max((90 - lat) / 180, 0), 0.999999);
  const x = Math.floor(u * canvasHost.width);
  const y = Math.floor(v * canvasHost.height);
  const pixel = ctx.getImageData(x, y, 1, 1).data;
  return (pixel[2] ?? 0) > (pixel[1] ?? 0) + 8;
}

/** Rejilla de meridianos y paralelos cada `paso` grados. */
export function createGrid(forma: Shape, radius: number, step = 15): LineSegments {
  const points: number[] = [];
  const point = (la: number, lo: number) => aThree(latLngToScene(forma, radius, la, lo));

  for (let lo = -180; lo < 180; lo += step) {
    for (let la = -90; la < 90; la += step) {
      const a = point(la, lo);
      const b = point(la + step, lo);
      points.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (let la = -75; la <= 75; la += step) {
    for (let lo = -180; lo < 180; lo += step) {
      const a = point(la, lo);
      const b = point(la, lo + step);
      points.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  const material = new LineBasicMaterial({ color: new Color("#3b6ea5"), transparent: true, opacity: 0.35 });
  return new LineSegments(geometry, material);
}

/**
 * Cúpula de alambre: meridianos cada 30° y anillos de altura. Se dibuja con
 * líneas y no con `WireframeGeometry` porque en el polo convergen cientos de
 * triángulos y se ve una mancha blanca.
 *
 * La geometría es unitaria (radio 1, altura 1) y se escala al colocarla; con
 * `escalaY` negativa sirve de cúpula inferior (el "infierno" del disco).
 */
export function createDome(color = "#d5dde8", opacity = 0.28): LineSegments {
  const points: number[] = [];
  const point = (lngDegrees: number, elevationDegrees: number) => {
    const lng = (lngDegrees * Math.PI) / 180;
    const ele = (elevationDegrees * Math.PI) / 180;
    return new Vector3(Math.cos(ele) * Math.cos(lng), Math.sin(ele), Math.cos(ele) * Math.sin(lng));
  };

  for (let lng = 0; lng < 360; lng += 30) {
    // Hasta 84° y no hasta el polo: cientos de meridianos convergiendo en un
    // punto, vistos desde arriba, se leen como una mancha blanca.
    for (let ele = 0; ele < 72; ele += 4) {
      const a = point(lng, ele);
      const b = point(lng, ele + 4);
      points.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (let ele = 15; ele <= 75; ele += 15) {
    for (let lng = 0; lng < 360; lng += 10) {
      const a = point(lng, ele);
      const b = point(lng + 10, ele);
      points.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  const material = new LineBasicMaterial({ color: new Color(color), transparent: true, opacity: opacity });
  return new LineSegments(geometry, material);
}

/**
 * Halo atmosférico: la penumbra que se ve de verdad en el terminador. El Sol
 * mide 0,53°, así que su sombra geométrica es casi dura; este halo, sumado a una
 * banda de terminador de unos grados, es lo que da el crepúsculo.
 */
export function createAtmosphere(radiusKm: number): Mesh {
  const geometry = new SphereGeometry(radiusKm * UNITS_PER_KM * 1.012, 48, 32);
  const material = new ShaderMaterial({
    uniforms: {
      sunDir: { value: new Vector3(1, 0, 0) },
      dayColor: { value: new Color("#7fb4ff") },
      nightColor: { value: new Color("#1b2b4a") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-view.xyz);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDir;
      uniform vec3 dayColor;
      uniform vec3 nightColor;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.6);
        float light = max(dot(normalize(vNormal), normalize(sunDir)), 0.0);
        vec3 color = mix(nightColor, dayColor, smoothstep(0.0, 0.55, light));
        gl_FragColor = vec4(color * rim, rim * 0.55);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: 1, // FrontSide: el halo
    blending: AdditiveBlending,
  });
  return new Mesh(geometry, material);
}

/**
 * Toro electromagnético que rodea el disco. Se anima en el bucle (giro y pulso).
 */
export function createTorus(radiusKm: number, thicknessKm: number, color = "#59d7ff"): Mesh {
  const geometry = new TorusGeometry(radiusKm * UNITS_PER_KM, Math.max(thicknessKm * UNITS_PER_KM, 0.02), 10, 128);
  const material = new MeshBasicMaterial({
    color: new Color(color),
    transparent: true,
    opacity: 0.75,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const torus = new Mesh(geometry, material);
  torus.rotation.x = Math.PI / 2;
  torus.renderOrder = 5;
  return torus;
}

/** Halo atmosférico del borde del disco: un anillo suave sobre la superficie. */
export function createDiscAtmosphere(radiusKm: number): Mesh {
  const geometry = new RingGeometry(radiusKm * UNITS_PER_KM * 0.985, radiusKm * UNITS_PER_KM * 1.02, 128, 1);
  const material = new MeshBasicMaterial({
    color: new Color("#9ecbff"),
    transparent: true,
    opacity: 0.12,
    blending: AdditiveBlending,
    side: 2,
    depthWrite: false,
  });
  const ring = new Mesh(geometry, material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  return ring;
}

/** Estrellas: solo el hemisferio superior (el cielo que se ve desde el suelo). */
export function createStars(radiusUnits = 60, howMany = 1800): Points {
  const positions = new Float32Array(howMany * 3);
  for (let i = 0; i < howMany; i += 1) {
    // Distribución uniforme sobre la esfera, recortada al hemisferio de arriba.
    const z = Math.random();
    const phi = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    positions[i * 3] = radiusUnits * r * Math.cos(phi);
    positions[i * 3 + 1] = radiusUnits * z;
    positions[i * 3 + 2] = radiusUnits * r * Math.sin(phi);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const material = new PointsMaterial({
    color: 0xdfe8ff,
    size: 0.35,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  return new Points(geometry, material);
}

/**
 * Disco del sol o de la luna: un punto de tamaño fijo en píxeles (el Sol mide
 * 0,53°, unos 6-8 px; una esfera se vería como un cuadrado). Se dibuja en el
 * fragment, como en la web y en Godot.
 */
export function createLuminary(kindOf: "sun" | "moon", pixels = 11): Points {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
  const material = new ShaderMaterial({
    uniforms: {
      color: { value: new Color(kindOf === "sun" ? "#fff6dc" : "#e6ecf7") },
      halo: { value: new Color(kindOf === "sun" ? "#ffd27a" : "#c9d6ee") },
      px: { value: pixels * Math.min(window.devicePixelRatio, 2) },
      squash: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float px;
      void main() {
        gl_PointSize = px;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform vec3 halo;
      uniform float squash;
      void main() {
        float d = length((gl_PointCoord - vec2(0.5)) * vec2(1.0, 1.0 / squash));
        float core = smoothstep(0.5, 0.36, d);
        float glow = smoothstep(0.5, 0.0, d) * 0.45;
        vec3 c = mix(halo, color, core);
        gl_FragColor = vec4(c, max(core, glow));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const point = new Points(geometry, material);
  point.renderOrder = 20;
  point.frustumCulled = false;
  return point;
}

/** Coloca una luminaria en la escena a partir de su posición de modelo (km). */
export function placeLuminary(object: { position: Vector3 } | undefined, positionKm: readonly number[], minHeight = 1): void {
  if (!object) return;
  const v: Vector3 = aThree(positionKm);
  if (v.length() < minHeight) v.setLength(minHeight);
  object.position.copy(v);
}

