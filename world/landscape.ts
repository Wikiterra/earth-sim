/**
 * landscape.ts — el mundo a pie, el mismo en tercera persona y con prismáticos:
 * mar o tierra curvados con el radio efectivo R', objetivos, Sol y Luna.
 *
 * Metros, centrada en el pie del observador. No hay una esfera de 6371 km en
 * float32: cada vértice se calcula en float64 como su caída bajo el plano
 * tangente (`surfacePoint`), así la precisión es la de la distancia local.
 * El horizonte que se ve sale de la geometría y de la profundidad, sin pintarlo.
 *
 * El personaje y el gnomon van en una segunda pasada (`foreground`), con su
 * propio plano cercano: así no estropean la profundidad de los kilómetros y
 * quedan siempre por delante del mundo y de las líneas del horizonte.
 *
 * Cerca hay relieve (`core/relief.ts`), anclado al mundo para que andar se
 * note, y piedras en tierra. Se apaga antes del horizonte y nunca lo tapa.
 */

import { soundSpeed } from "../core/flight";
import { impactShake, restFeel, speedFov, stepFeel } from "../core/flight-feel";
import { turnHero } from "../core/hero-turn";
import { createClouds } from "./clouds";
import { LOCAL_GROUND_TO_M, Planet } from "./planet";
import { RADIUS_FE } from "../core/astro";
import { createLanding } from "./landing";
import { createSpray } from "./spray";
import { HAZE_EXTINCTION, KELVIN_TAN, wake } from "../core/water";
import { createHero, createLaser, HERO_EYES, HERO_PIVOT, loadRealHero, poseHero, type Pose } from "./hero";
import {
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RingGeometry,
  Scene,
  ShaderMaterial,
  type SkinnedMesh,
  ShadowMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from "three";
import { twilight } from "../core/atmosphere";
import { groundHeight, intersectGround, pickAim, pointAt, type AimInfo } from "../core/aim";
import { refractionAt } from "../core/atmosphere";
import { shapeView } from "../core/shape-horizon";
import { createSpeedEffects, type SpeedEffects } from "./speed-effects";
import { visibilityAt,
  viewData,
  flatView,
  verticalFov,
  surfacePoint,
  type ViewData,
} from "../core/horizon-view";
import {
  MAX_REACH_M,
  MAX_AMPLITUDE_M,
  reliefAmplitude,
  OCTAVES,
  reliefShape,
  FLAT_RADIUS_M,
} from "../core/relief";
import { EYE_HEIGHT_M, PLANET_RADIUS_M } from "../core/walker";
import { wrapLng } from "../core/world-geometry";
import { apparentRefraction, flattening } from "../core/physics";
import type { SimState } from "../sim/state";
import { groundAt, offsetPoint } from "../core/local-terrain";
import { createLuminary, currentTerrain, isWaterAt, terrainVersion } from "./sky";
import { drawHorizon } from "./horizon";

const RINGS = 220;
const SECTORS = 360;
/** Acimut de cada objetivo (grados): separados para que no se tapen. */
/** El cielo empieza a oscurecerse aquí (m) y el suelo local a fundirse aquí. */
const SPACE_FROM_M = 20_000;
const GROUND_FADE_FROM_M = 10_000;
const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(Math.max((x - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};
const M_PER_DEGREE = 111_320;
/** Lado de la celda de piedras (m) y celdas a cada lado del observador. */
const CELL_M = 11;
const CELL_RADIUS = 14;
/** Andado mínimo (m) para volver a calcular el relieve. */
const RELIEF_STEP_M = 0.05;
/** Con elevación real: hasta dónde se dibuja y cuánto se anda antes de remuestrear. */
const TERRAIN_REACH_M = 350_000;
const RESAMPLE_M = 25;
/** Más allá de esto de golpe (teletransporte) se muestrea en el acto. */
const JUMP_RESAMPLE_M = 3000;
/** Lo que el muestreo del terreno puede ocupar de cada fotograma (ms). */
const SAMPLING_BUDGET_MS = 4;

interface GroundMesh {
  key: string;
  geometry: BufferGeometry;
  /** La malla lisa, antes del relieve. */
  smooth: Float32Array;
  far: number;
}

/** Las caras de la rejilla polar son siempre las mismas: se calculan una vez. */
let groundFaces: BufferAttribute | null = null;

function groundIndex(rings: number, columns: number): BufferAttribute {
  if (groundFaces && groundFaces.count === (rings - 1) * (columns - 1) * 6) return groundFaces.clone();
  const faces = new Uint32Array((rings - 1) * (columns - 1) * 6);
  let n = 0;
  for (let i = 1; i < rings; i += 1) {
    for (let j = 1; j < columns; j += 1) {
      const v = i * columns + j;
      const before = v - columns;
      // Cara visible hacia arriba.
      faces.set([before - 1, v, v - 1, before - 1, before, v], n);
      n += 6;
    }
  }
  groundFaces = new BufferAttribute(faces, 1);
  return groundFaces.clone();
}
/** Distancia de la cámara en tercera persona (órbita alrededor del héroe), en metros. */
const CAMERA_DISTANCE = 7.6;
/** Altura del punto al que mira la cámara sobre los pies del héroe, en metros. */
const CAMERA_TARGET_M = 3.1;
/** Alcance del apuntado láser: hasta el borde del mundo visible y algo de cielo. */
const AIM_MAX_M = 400_000;
const AIM_SKY_M = 5000;

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform vec3 zenith;
uniform vec3 horizonColor;
/** Atardecer 0..1 y rumbo (x, z) del Sol: el naranja se concentra por su lado. */
uniform float dusk;
uniform vec2 sunSide;
void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 color = mix(horizonColor, zenith, pow(h, 0.45));
  float toward = max(dot(dir.xz / max(length(dir.xz), 0.001), sunSide), 0.0);
  float low = pow(1.0 - h, 5.0);
  color = mix(color, vec3(0.95, 0.19, 0.035), dusk * low * (0.25 + 0.6 * pow(toward, 3.0)));
  color += vec3(0.9, 0.42, 0.08) * dusk * pow(toward, 24.0) * pow(1.0 - h, 14.0) * 0.6;
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`;

/** Número como literal float de GLSL. */
const glsl = (x: number) => x.toFixed(6);

/**
 * El relieve se calcula aquí para no recorrer la malla en la CPU en cada paso.
 * Es la misma fórmula que `core/relief.ts` (la que prueban los tests y coloca
 * las piedras), con sus constantes.
 */
const GROUND_VERTEX = /* glsl */ `
attribute vec2 surface;
uniform vec2 shift;
uniform vec2 walked;
uniform float height;
uniform float reach;
uniform float radius;
uniform float scale;
varying vec2 vRel;
varying vec3 vView;
varying float vDistance;
varying float vShade;
varying vec2 vWorld;
varying vec2 vSurface;
varying float vSlope;
void main() {
  vRel = position.xz - shift;
  float d = length(vRel);
  vSurface = surface;
  // Luz de ladera del terreno real, desde el noroeste.
  vSlope = clamp(-(normal.x + normal.z) * 1.6, -0.45, 0.45);
  vWorld = walked + position.xz;
  vDistance = d;
  float upTo = min(0.6 * reach, ${glsl(MAX_REACH_M)});
  float amplitude = 0.0;
  if (d > 0.0 && d < upTo && surface.x < 0.5) {
    float sightDrop = (reach - d) * (reach - d) / (2.0 * radius);
    amplitude = min(${glsl(MAX_AMPLITUDE_M)}, min(0.5 * height, 0.5 * sightDrop))
      * smoothstep(0.0, ${glsl(FLAT_RADIUS_M)}, d) * (1.0 - smoothstep(0.35 * upTo, upTo, d)) * scale;
  }
  float high = 0.0;
  vec2 slope = vec2(0.0);
  if (amplitude > 0.0) {
    vec2 p = vWorld;
${OCTAVES.map(
  ({ wave, weight, twist }) => `    {
      float ve = ${glsl(weight)} * (1.0 - smoothstep(${glsl(12 * wave)}, ${glsl(30 * wave)}, d));
      float c = ${glsl(Math.cos(twist))};
      float s = ${glsl(Math.sin(twist))};
      float k = ${glsl((2 * Math.PI) / wave)};
      float u = (p.x * c - p.y * s) * k;
      float v = (p.x * s + p.y * c) * k * 0.83;
      high += ve * sin(u) * cos(v);
      float du = ve * cos(u) * cos(v) * k;
      float dv = -ve * sin(u) * sin(v) * k * 0.83;
      slope += vec2(du * c + dv * s, -du * s + dv * c);
    }`,
).join("\n")}
  }
  // Luz fija desde el suroeste: laderas claras y oscuras, y cimas claras.
  float hillside = clamp((slope.x - slope.y) * 6.0, -0.45, 0.45);
  vShade = (hillside + 0.25 * high) * min(1.0, amplitude);
  vec4 world = modelMatrix * vec4(position.x, position.y + amplitude * high, position.z, 1.0);
  vView = world.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/** Azul oscuro con algo de bruma a lo lejos: el borde tiene que seguir leyéndose. */
const GROUND_FRAGMENT = /* glsl */ `
varying float vDistance;
varying float vShade;
uniform vec3 nearColor;
uniform vec3 farColor;
uniform vec3 seaNear;
uniform vec3 seaFar;
uniform float reach;
uniform float daylight;
uniform float snowline;
uniform float time;
uniform vec3 sunDir;
uniform vec3 skyColor;
uniform float visibility;
/** Parte del suelo local que ya deja ver el planeta, 0..1. */
uniform float fade;
/** Cuánto se mira el mar desde el aire, 0..1: desde arriba apenas espeja el cielo. */
uniform float aloft;
/** Rumbo (x, z), fuerza y largo de la estela. */
uniform vec4 wake;
varying vec2 vRel;
varying vec3 vView;
varying vec2 vWorld;
varying vec2 vSurface;
varying float vSlope;

/** Azar por celda; el módulo va sobre cada esquina para que no haya costuras. */
float hash(vec2 cell) {
  return fract(sin(dot(mod(cell, 289.0), vec2(1.0, 57.0))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}

void main() {
  // Manchas y motas ancladas al mundo: sin ellas, andar sobre llano no se ve.
  float specks = (noise(vWorld * 1.7) - 0.5) * (1.0 - smoothstep(10.0, 60.0, vDistance));
  float patches = (noise(vWorld * 0.11) - 0.5) * (1.0 - smoothstep(80.0, 600.0, vDistance));
  float water = step(0.5, vSurface.x);
  float surfaceTone = 1.0 + mix(0.3, 0.12, water) * (specks + patches);
  float t = clamp(vDistance / reach, 0.0, 1.0);
  // La bruma se come el contraste del relieve antes que el color.
  float contrast = 1.0 - smoothstep(0.0, 0.25, t);
  // Hierba, roca y nieve según la cota; el agua, con sus dos colores.
  vec3 rock = vec3(0.19, 0.15, 0.11) * daylight;
  vec3 snow = vec3(0.75, 0.79, 0.84) * daylight;
  vec3 land = mix(nearColor, rock, smoothstep(1400.0, 3200.0, vSurface.y));
  land = mix(land, snow, smoothstep(snowline - 300.0, snowline + 300.0, vSurface.y));
  vec3 near = mix(land, seaNear, water) * surfaceTone * (1.0 + vShade * contrast + vSlope * (1.0 - water));
  vec3 far = mix(mix(farColor, snow, 0.6 * smoothstep(snowline - 300.0, snowline + 300.0, vSurface.y)) * (1.0 + 0.6 * vSlope), seaFar, water);
  vec3 color = mix(near, far, t * t * 0.8);
  if (water > 0.5) {
    // Olas: tres trenes de ondas, rotos con ruido, inclinan la normal; lejos se alisan.
    float calm = 1.0 - smoothstep(60.0, 900.0, vDistance);
    float gust = noise(vWorld * 0.09 + time * 0.05) * 6.0;
    float ripple = noise(vWorld * 0.31 - time * 0.2) * 5.0;
    vec2 tilt = vec2(0.0);
    tilt += vec2(0.8, 0.6) * cos(dot(vWorld, vec2(0.8, 0.6)) * 0.9 - time * 2.9 + ripple) * 0.05;
    tilt += vec2(-0.5, 0.87) * cos(dot(vWorld, vec2(-0.5, 0.87)) * 0.37 - time * 1.9 + gust) * 0.05;
    tilt += vec2(0.97, -0.24) * cos(dot(vWorld, vec2(0.97, -0.24)) * 0.11 - time * 1.04 + gust * 0.6) * 0.05;
    vec3 normalW = normalize(vec3(-tilt.x * calm, 1.0, -tilt.y * calm));
    vec3 ray = normalize(vView);
    // Fresnel: de canto el agua es un espejo del cielo; desde arriba, no.
    float fresnel = 0.02 + 0.98 * pow(1.0 - clamp(dot(-ray, normalW), 0.0, 1.0), 5.0);
    color = mix(color, skyColor, fresnel * 0.85 * (1.0 - 0.8 * aloft));
    float glint = pow(max(dot(reflect(ray, normalW), sunDir), 0.0), mix(60.0, 300.0, calm));
    color += vec3(1.0, 0.92, 0.75) * glint * step(0.0, sunDir.y) * daylight;
    // Estela en V con el ángulo de Kelvin.
    float back = -dot(vRel, wake.xy);
    if (wake.z > 0.0 && back > 0.0 && back < wake.w) {
      float side = abs(vRel.x * wake.y - vRel.y * wake.x);
      float edge = back * ${glsl(KELVIN_TAN)};
      float arms = 1.0 - smoothstep(0.0, 0.8 + back * 0.03, abs(side - edge));
      float churn = (1.0 - smoothstep(0.5, 2.0 + back * 0.02, side)) * (0.6 + 0.4 * noise(vWorld * 1.3 - time));
      float foam = max(arms * 0.75, churn) * wake.z * (1.0 - back / wake.w);
      color = mix(color, vec3(0.9, 0.95, 1.0) * (0.25 + 0.75 * daylight), clamp(foam, 0.0, 1.0));
    }
  }
  // Bruma de Koschmieder según la visibilidad del medio.
  float haze = 1.0 - exp(-${glsl(HAZE_EXTINCTION)} * vDistance / max(visibility, 1.0));
  // Se desvanece sobre el planeta de debajo; un punteado se ve como motas.
  gl_FragColor = vec4(mix(color, skyColor, haze), 1.0 - fade);
  #include <colorspace_fragment>
}
`;

/** La superficie del agua bajo el héroe: se conserva lo que queda por encima. */
const WATERLINE = new Plane(new Vector3(0, 1, 0), 0);

export class Landscape {
  private readonly planet = new Planet(RADIUS_FE);
  private surfaceSource: ShaderMaterial | null = null;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 1, 100_000);
  /** Lo que está a unos metros: el personaje y su sombra. */
  private readonly foreground = new Scene();
  private readonly nearCamera = new PerspectiveCamera(50, 1, 0.1, 600);
  private readonly avatar = createHero();
  /** Rayos de longitud unidad: se escalan y orientan hacia el punto apuntado. */
  private readonly laser = createLaser();
  /** Lo enciende la escena. */
  laserOn = false;
  /** Metros de los pies bajo el agua; lo pone la escena. */
  submerged = 0;
  private splashLeft = 0;
  private splashPower = 0;
  /** Segundos desde el disparo, para la animación. */
  private shot = 0;
  private clock = 0;
  /** Rumbo propio del héroe (grados, 0 = norte): sigue la mirada, el avance o el salto. */
  private heroYaw = 0;
  private heroYawReady = false;
  /** Última información publicada del apuntado, para no repetir avisos. */
  private aimKey = "";
  private aimListener: ((info: AimInfo | null) => void) | null = null;
  /** Estela supersónica, anillos de pulso y vórtices laterales. */
  private readonly speedFx: SpeedEffects = createSpeedEffects();
  private readonly flash = new Mesh(new SphereGeometry(0.09, 12, 8), new MeshBasicMaterial({ color: 0xffd0c0, transparent: true, depthWrite: false }));
  /** Fogonazo y anillo en el punto alcanzado por el láser. */
  private readonly impact = createImpact();
  private readonly shadow = new Mesh(new CircleGeometry(FLAT_RADIUS_M, 48), new ShadowMaterial({ opacity: 0.45 }));
  private readonly nearSun = new DirectionalLight(0xfff4e0, 1);
  private readonly nearAmbient = new AmbientLight(0x8899bb, 0.9);
  /** Luz de relleno desde la cámara: el héroe se lee también de espaldas al Sol. */
  private readonly nearFill = new DirectionalLight(0xbcd6ff, 0.6);
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly ground: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly sunDirection = createLuminary("sun", 16);
  private readonly moonValue = createLuminary("moon", 12);
  private readonly sunLight = new DirectionalLight(0xfff4e0, 1.6);
  private readonly ambient = new AmbientLight(0x8899bb, 1.1);
  private data: ViewData;
  private groundKey = "";
  /** Malla lisa: caída por curvatura y posición de cada vértice sin el terreno. */
  private smooth = new Float32Array(0);
  private sampled = "";
  private pending: GroundMesh | null = null;
  private water = false;
  private sampling: Generator<void, void> | null = null;
  /** Dónde estaba el personaje al muestrear el terreno (m, este y sur). */
  private sampledAt = { x: 0, z: 0 };
  private farthest = 0;
  private readonly rocks = new InstancedMesh(
    new IcosahedronGeometry(1, 0),
    new MeshLambertMaterial({ color: 0x8a8670 }),
    (CELL_RADIUS * 2 + 1) ** 2,
  );
  /** Metros andados en primera persona: x = este, z = sur. */
  private walked = { x: 0, z: 0 };
  private last: { lat: number; lng: number };
  private reliefKey = "";
  private disposed = false;

  constructor(
    private readonly state: SimState,
    renderer: WebGLRenderer,
  ) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    this.data = this.computeView(state.WalkAltitude);
    this.last = { lat: state.ObserverLat, lng: state.ObserverLong };
    this.rocks.frustumCulled = false;
    this.sky = new Mesh(
      new SphereGeometry(1, 48, 24),
      new ShaderMaterial({
        uniforms: { zenith: { value: new Color() }, horizonColor: { value: new Color() }, dusk: { value: 0 }, sunSide: { value: new Vector2(0, 1) } },
        vertexShader: SKY_VERTEX,
        fragmentShader: SKY_FRAGMENT,
        side: BackSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;

    this.ground = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        uniforms: {
          nearColor: { value: new Color() },
          farColor: { value: new Color() },
          seaNear: { value: new Color() },
          seaFar: { value: new Color() },
          daylight: { value: 1 },
          snowline: { value: 5000 },
          time: { value: 0 },
          sunDir: { value: new Vector3(0, 1, 0) },
          skyColor: { value: new Color() },
          visibility: { value: 100_000 },
          fade: { value: 0 },
          aloft: { value: 0 },
          wake: { value: new Vector4() },
          shift: { value: new Vector2() },
          reach: { value: 1 },
          height: { value: 1.7 },
          grain: { value: 0 },
          radius: { value: 1 },
          scale: { value: 1 },
          walked: { value: new Vector2() },
        },
        vertexShader: GROUND_VERTEX,
        fragmentShader: GROUND_FRAGMENT,
      }),
    );
    this.ground.frustumCulled = false;

    this.sunLight.position.set(-0.5, 0.8, 0.6);
    this.scene.add(this.planet.group, this.sky, this.ground, this.sunLight, this.ambient, this.sunDirection, this.moonValue, this.rocks, this.impact, this.clouds.group);

    const shadowSettings = this.nearSun.shadow;
    this.nearSun.castShadow = true;
    shadowSettings.mapSize.set(2048, 2048);
    Object.assign(shadowSettings.camera, { near: 0.5, far: 80, left: -14, right: 14, top: 14, bottom: -14 });
    shadowSettings.bias = -0.0005;
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.receiveShadow = true;
    const body = this.avatar.getObjectByName("body")!;
    body.add(this.laser, this.flash, this.speedFx.group);
    this.flash.position.set(0, HERO_EYES.y - HERO_PIVOT, HERO_EYES.z - 0.04);
    this.flash.visible = false;
    this.nearFill.position.set(0.4, 1.4, 2.2);
    this.foreground.add(this.nearSun, this.nearAmbient, this.nearFill, this.avatar, this.shadow, this.landing.group, this.spray.points);
    // El humano realista de Character-Studio llega aparte: hasta entonces se
    // ve la figura procedural de reserva.
    void loadRealHero(this.avatar).then((loaded) => {
      if (loaded && !this.disposed) this.refresh();
    });
  }

  /**
   * En primera persona, dónde caen en pantalla (px CSS) los dos ojos del
   * observador y con qué ángulo miran al retículo. Los haces de la mirada salen
   * de ahí.
   */
  eyeBeams(width: number, high: number, tx: number, ty: number): Array<{ x: number; y: number; angle: number }> {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const right = new Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const front = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    // Un metro por delante: la separación entre ojos son unos píxeles, también
    // con el campo estrecho del telescopio.
    const origin = cam.position.clone().addScaledVector(front, 1);
    return [-1, 1].map((side) => {
      const p = origin.clone().addScaledVector(right, side * 0.085).project(cam);
      const x = ((p.x + 1) / 2) * width;
      const y = ((1 - p.y) / 2) * high;
      return { x, y, angle: (Math.atan2(ty - y, tx - x) * 180) / Math.PI };
    });
  }

  /** El material del mapa general, para dibujar el planeta desde el aire. */
  setSurface(material: ShaderMaterial): void {
    this.surfaceSource = material;
  }

  /** Avisa de lo apuntado (o de que el láser se apagó). */
  setAimListener(listener: (info: AimInfo | null) => void): void {
    this.aimListener = listener;
  }

  private publishAim(info: AimInfo | null): void {
    const key = info ? `${info.kind}|${info.distance.toFixed(1)}|${info.height.toFixed(1)}` : "";
    if (key === this.aimKey) return;
    this.aimKey = key;
    this.aimListener?.(info);
  }

  private computeView(height: number): ViewData {
    const e = this.state;
    // Atmósfera estándar: a más altura, menos aire y menos refracción.
    const view = viewData(height, refractionAt(e.Refraction, height, e.Pressure, e.Temperature));
    return e.WorldShape === "sphere" ? view : flatView(view);
  }

  refresh(): void {
    // Los datos son los del punto de vista: el ojo, o la cámara que sigue al
    // personaje, para que el horizonte dibujado y sus líneas coincidan.
    const point = this.viewpoint();
    this.data = this.computeView(point.y);
    const sunDirection = (this.state.derived.SunAnglesGlobe as { elevation: number }).elevation;
    const day = Math.min(Math.max((sunDirection + 6) / 30, 0), 1);
    const sky = this.sky.material.uniforms;
    (sky.zenith!.value as Color).lerpColors(new Color("#040814"), new Color("#2a63a8"), 0.08 + day * 0.92);
    (sky.horizonColor!.value as Color).lerpColors(new Color("#1b2741"), new Color("#cfe0f2"), 0.12 + day * 0.88);
    // Atardecer: la bruma del suelo toma el color del horizonte, así que se tiñe con él.
    const dusk = twilight(sunDirection);
    (sky.horizonColor!.value as Color).lerp(new Color("#e89466"), dusk * 0.7);
    (sky.zenith!.value as Color).lerp(new Color("#3b3566"), dusk * 0.4);
    const sunAzimuth = ((this.state.derived.SunAnglesGlobe as { azimuth: number }).azimuth * Math.PI) / 180;
    (sky.sunSide!.value as Vector2).set(Math.sin(sunAzimuth), -Math.cos(sunAzimuth));
    sky.dusk!.value = dusk;
    const ground = this.ground.material.uniforms;
    // Cada vértice sabe si es tierra o agua; aquí van los colores de las dos.
    const water = isWaterAt(this.state.ObserverLat, this.state.ObserverLong);
    const light = 0.15 + day * 0.85;
    for (const [uniform, dark, bright] of [
      [ground.nearColor!, "#050b16", "#3d5230"],
      [ground.farColor!, "#0c1426", "#7d8f72"],
      [ground.seaNear!, "#050b16", "#0f3a5c"],
      [ground.seaFar!, "#0c1426", "#4d7a9c"],
    ] as const) {
      (uniform.value as Color).lerpColors(new Color(dark), new Color(bright), light);
    }
    // Al subir, los colores se acercan a los del mapa antes de fundirse con él.
    const toMap = smooth(2_000, 20_000, this.state.WalkAltitude) * light;
    for (const [uniform, map] of [
      [ground.nearColor!, "#5d7a3f"],
      [ground.farColor!, "#6f8a58"],
      [ground.seaNear!, "#1d4f80"],
      [ground.seaFar!, "#2c5f8c"],
    ] as const) {
      (uniform.value as Color).lerp(new Color(map), toMap);
    }
    ground.fade!.value = smooth(GROUND_FADE_FROM_M, LOCAL_GROUND_TO_M, this.state.WalkAltitude);
    this.ground.material.transparent = ground.fade!.value > 0;
    ground.daylight!.value = light;
    ground.aloft!.value = smooth(500, GROUND_FADE_FROM_M, this.state.WalkAltitude);
    ground.snowline!.value = Math.max(300, 5200 - 60 * Math.abs(this.state.ObserverLat));
    ground.reach!.value = this.data.distance;
    this.overWater = water;
    // La bruma es del aire: por encima de la atmósfera deja de tapar el suelo.
    ground.visibility!.value = visibilityAt(this.state.Visibility, this.state.WalkAltitude);
    // Y el cielo se vuelve negro.
    const space = Math.min(Math.max((this.state.WalkAltitude - SPACE_FROM_M) / 100_000, 0), 1);
    (sky.zenith!.value as Color).lerp(new Color("#000000"), space);
    (sky.horizonColor!.value as Color).lerp(new Color("#05070d"), space);
    sky.dusk!.value = dusk * (1 - space);
    const terrain = currentTerrain();
    const elevation = terrain ? groundAt(terrain, this.state.ObserverLat, this.state.ObserverLong).height : 0;
    if (this.surfaceSource) this.planet.update(this.state, this.surfaceSource, elevation);
    this.ground.visible = this.state.WalkAltitude < LOCAL_GROUND_TO_M;
    (ground.skyColor!.value as Color).copy(sky.horizonColor!.value as Color);

    if (this.ground.visible) {
      this.buildGround();
      this.applyRelief(water);
    } else this.rocks.visible = false;
    this.placeCamera(point);
    this.placeBodies();
    this.placeForeground(day);
  }

  /** Altura de los pies del personaje: 0 en el suelo, la del vuelo si sube. */
  private feetHeight(): number {
    return Math.max(0, this.state.WalkAltitude - EYE_HEIGHT_M) - this.depth();
  }

  /** Hundimiento con el cabeceo de quien flota. */
  private depth(): number {
    return this.submerged > 0 ? this.submerged + Math.sin(this.clock * 2.1) * 0.06 * Math.min(this.submerged, 1) : 0;
  }

  /** Chapuzón: agua que salta alrededor, más cuanto más fuerte se cae. */
  splash(speed: number): void {
    this.splashLeft = Math.min(0.15 + speed * 0.02, 0.6);
    this.splashPower = Math.min(0.1 + speed / 40, 1);
    this.landedAt = null;
    this.landing.splash(this.splashPower);
  }

  /** Punto al que mira la cámara en tercera persona: el centro del héroe. */
  private cameraTarget(): Vector3 {
    return new Vector3(0, this.feetHeight() + CAMERA_TARGET_M, 0);
  }

  /**
   * Posición de la cámara: en los ojos (primera persona) o en órbita alrededor
   * del héroe, mirando hacia donde apuntan el rumbo (`WalkHeading`) y el
   * cabeceo (`WalkPitch`) de la cámara.
   */
  private viewpoint(): Vector3 {
    const e = this.state;
    if (e.HorizonMode) return new Vector3(0, e.WalkAltitude - this.depth(), 0);
    const h = (e.WalkHeading * Math.PI) / 180;
    // Muy alto, la cámara sube y mira hacia abajo para que el mundo quede bajo el héroe.
    const high = Math.min(Math.max((e.WalkAltitude - 50_000) / 2_000_000, 0), 1);
    const lookDown = high * high * (3 - 2 * high) * 65;
    const p = (Math.max(e.WalkPitch - lookDown, -89) * Math.PI) / 180;
    const forward = new Vector3(Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p));
    const eye = this.cameraTarget().addScaledVector(forward, -CAMERA_DISTANCE);
    eye.y = Math.max(eye.y, 0.35);
    return eye;
  }

  /** Sol y Luna en su azimut de brújula, levantados por la refracción. */
  private placeBodies(): void {
    const e = this.state;
    const far = (this.camera.near + this.camera.far) / 2;
    for (const [point, angles, shown] of [
      [this.sunDirection, e.derived.SunAnglesGlobe, e.ShowSun],
      [this.moonValue, e.derived.MoonAnglesGlobe, e.ShowMoon],
    ] as const) {
      const { azimuth, elevation } = angles as { azimuth: number; elevation: number };
      const az = (azimuth * Math.PI) / 180;
      const el = ((elevation + apparentRefraction(elevation)) * Math.PI) / 180;
      const eyePos = this.camera.position;
      // Sin prueba de profundidad: bajo el horizonte se oculta aquí.
      point.visible = shown && el > -this.data.refractedDip;
      (point.material as ShaderMaterial).uniforms.squash!.value = flattening(elevation);
      point.position.set(
        eyePos.x + far * Math.cos(el) * Math.sin(az),
        eyePos.y + far * Math.sin(el),
        eyePos.z - far * Math.cos(el) * Math.cos(az),
      );
    }
  }

  /** Malla radial: densa cerca, espaciada a lo lejos y con un anillo en el horizonte. */
  private buildGround(): void {
    const { height, radius, distance } = this.data;
    // Al subir, la malla solo se rehace cada 1 % de altura.
    const key = `${Math.round(Math.log(height) * 20)}|${radius.toFixed(0)}|${currentTerrain() ? 1 : 0}`;
    if (key === (this.pending?.key ?? this.groundKey)) return;
    // Mientras se prepara una malla, se la deja acabar: si no, subiendo nunca llega.
    const replaces = this.groundKey === "" || this.groundKey.endsWith("|1") !== Boolean(currentTerrain());
    if (this.pending && !replaces) return;

    const first = height * 0.1;
    const last = Math.max(distance * 1.6 + 2000, currentTerrain() ? TERRAIN_REACH_M : 0);
    const ratio = (last / first) ** (1 / (RINGS - 1));
    const distanceList = [0, distance];
    for (let i = 0; i < RINGS; i += 1) distanceList.push(first * ratio ** i);
    distanceList.sort((a, b) => a - b);

    const columns = SECTORS + 1;
    const positions = new Float32Array(distanceList.length * columns * 3);
    distanceList.forEach((d, i) => {
      const p = surfacePoint(d, radius);
      for (let j = 0; j < columns; j += 1) {
        const a = (j / SECTORS) * Math.PI * 2;
        positions.set([p.ahead * Math.sin(a), -p.drop, -p.ahead * Math.cos(a)], (i * columns + j) * 3);
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("surface", new BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
    geometry.setIndex(groundIndex(distanceList.length, columns));
    const next: GroundMesh = { key, geometry, smooth: positions.slice(), far: last };
    this.pending?.geometry.dispose();
    this.sampling = null;
    if (replaces) {
      this.pending = null;
      this.install(next);
      this.sampled = "";
    } else {
      // La malla vieja sigue en pantalla hasta que la nueva tenga su relieve.
      this.pending = next;
    }
  }

  private install({ key, geometry, smooth, far }: GroundMesh): void {
    if (this.ground.geometry !== geometry) this.ground.geometry.dispose();
    this.ground.geometry = geometry;
    this.smooth = smooth;
    this.groundKey = key;
    this.farthest = far;
  }

  /**
   * Da a cada vértice la cota real de su latitud y longitud. Entre dos muestreos
   * la malla se desplaza con lo andado, que es mucho más barato. Con la malla ya
   * en pantalla, el muestreo se reparte entre fotogramas (`stepSampling`).
   */
  private sampleTerrain(water: boolean): void {
    this.water = water;
    const terrain = currentTerrain();
    const moved = Math.hypot(this.walked.x - this.sampledAt.x, this.walked.z - this.sampledAt.z);
    const mesh = this.pending ?? { key: this.groundKey, geometry: this.ground.geometry, smooth: this.smooth, far: this.farthest };
    const key = `${mesh.key}|${terrain ? terrainVersion() : water}`;
    const altitude = this.state.WalkAltitude;
    // Malla sin relieve todavía o un salto lejos: no puede esperar.
    const urgent = this.sampled === "" || moved > Math.max(JUMP_RESAMPLE_M, altitude * 4);
    // Desde lo alto y deprisa no hace falta repetir el muestreo tan a menudo.
    if (!urgent && (this.sampling || (!this.pending && key === this.sampled && moved < Math.max(RESAMPLE_M, altitude)))) return;
    this.sampled = key;
    this.sampling = this.samplingJob(water, mesh);
    if (urgent) this.stepSampling(Infinity);
  }

  /** Avanza el muestreo en curso hasta agotar `budgetMs`; al acabar lo estrena. */
  private stepSampling(budgetMs: number): boolean {
    if (!this.sampling) return false;
    const start = performance.now();
    do {
      if (this.sampling.next().done) {
        this.sampling = null;
        return true;
      }
    } while (performance.now() - start < budgetMs);
    return false;
  }

  /** El muestreo, por tramos: trabaja aparte y cambia la malla de una vez. */
  private *samplingJob(water: boolean, mesh: GroundMesh): Generator<void, void> {
    const terrain = currentTerrain();
    const at = { ...this.walked };
    const { ObserverLat: lat, ObserverLong: lng } = this.state;
    const base = terrain ? groundAt(terrain, lat, lng).height : 0;
    const { geometry, smooth } = mesh;
    const position = geometry.getAttribute("position") as BufferAttribute;
    const surface = geometry.getAttribute("surface") as BufferAttribute;
    const normal = geometry.getAttribute("normal") as BufferAttribute | undefined;
    const count = position.count;
    const heights = new Float32Array(count);
    const kinds = new Float32Array(count * 2);
    // Se muestrea un sector de cada dos y el de en medio se interpola: la mitad
    // de coste, y a esa separación el terreno no cambia tanto.
    const columns = SECTORS + 1;
    for (let start = 0; start < count; start += columns) {
      for (let j = 0; j < columns; j += 2) {
        const v = start + j;
        const x = smooth[v * 3]!;
        const z = smooth[v * 3 + 2]!;
        if (!terrain) {
          heights[v] = smooth[v * 3 + 1]!;
          kinds[v * 2] = water ? 1 : 0;
          continue;
        }
        const p = offsetPoint(lat, lng, (Math.atan2(x, -z) * 180) / Math.PI, Math.hypot(x, z));
        const g = groundAt(terrain, p.lat, p.lng);
        heights[v] = smooth[v * 3 + 1]! + g.height - base;
        kinds[v * 2] = g.water ? 1 : 0;
        kinds[v * 2 + 1] = g.height;
      }
      for (let j = 1; j < columns; j += 2) {
        const v = start + j;
        heights[v] = (heights[v - 1]! + heights[v + 1]!) / 2;
        kinds[v * 2] = (kinds[v * 2 - 2]! + kinds[v * 2 + 2]!) / 2;
        kinds[v * 2 + 1] = (kinds[v * 2 - 1]! + kinds[v * 2 + 3]!) / 2;
      }
      yield;
    }
    // Normales de la rejilla polar, también por anillos: la luz de ladera sale de ellas.
    const normals = new Float32Array(count * 3);
    const x = (v: number) => smooth[v * 3]!;
    const z = (v: number) => smooth[v * 3 + 2]!;
    for (let start = 0; start < count; start += columns) {
      const inner = start >= columns ? -columns : 0;
      const outer = start + columns < count ? columns : 0;
      for (let j = 0; j < columns; j += 1) {
        const v = start + j;
        const left = j > 0 ? v - 1 : start + columns - 2;
        const right = j < columns - 1 ? v + 1 : start + 1;
        const ax = x(v + outer) - x(v + inner);
        const ay = heights[v + outer]! - heights[v + inner]!;
        const az = z(v + outer) - z(v + inner);
        const bx = x(right) - x(left);
        const by = heights[right]! - heights[left]!;
        const bz = z(right) - z(left);
        let nx = ay * bz - az * by;
        let ny = az * bx - ax * bz;
        let nz = ax * by - ay * bx;
        const length = (ny < 0 ? -1 : 1) * (Math.hypot(nx, ny, nz) || 1);
        nx /= length;
        ny /= length;
        nz /= length;
        normals[v * 3] = nx;
        normals[v * 3 + 1] = ny;
        normals[v * 3 + 2] = nz;
      }
      yield;
    }
    for (let v = 0; v < count; v += 1) position.setY(v, heights[v]!);
    (surface.array as Float32Array).set(kinds);
    position.needsUpdate = true;
    surface.needsUpdate = true;
    if (normal) {
      (normal.array as Float32Array).set(normals);
      normal.needsUpdate = true;
    } else {
      geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    }
    this.sampledAt = at;
    if (mesh === this.pending) {
      this.pending = null;
      this.install(mesh);
    }
  }

  /** Cota bajo un punto a `x` m al este y `z` al sur, respecto al personaje. */
  private rise(x: number, z: number): number {
    const terrain = currentTerrain();
    if (!terrain) return 0;
    const { ObserverLat: lat, ObserverLong: lng } = this.state;
    const p = offsetPoint(lat, lng, (Math.atan2(x, -z) * 180) / Math.PI, Math.hypot(x, z));
    return groundAt(terrain, p.lat, p.lng).height - groundAt(terrain, lat, lng).height;
  }

  /** La malla muestreada en `sampledAt`, corrida hasta donde está ahora el héroe. */
  private placeGround(): void {
    const shift = { x: this.walked.x - this.sampledAt.x, z: this.walked.z - this.sampledAt.z };
    // El suelo bajo los pies queda siempre a cota cero.
    // Las cotas de la malla son relativas al punto muestreado: se sube o baja
    // lo que ese punto está por encima o por debajo del actual.
    this.ground.position.set(-shift.x, this.rise(-shift.x, -shift.z), -shift.z);
    const u = this.ground.material.uniforms;
    (u.walked!.value as Vector2).set(this.sampledAt.x, this.sampledAt.z);
    (u.shift!.value as Vector2).set(shift.x, shift.z);
  }

  /** Cuenta lo andado y mueve con ello el relieve y las piedras. */
  private applyRelief(water: boolean): void {
    const e = this.state;
    const north = (e.ObserverLat - this.last.lat) * M_PER_DEGREE;
    const dLng = ((e.ObserverLong - this.last.lng + 540) % 360) - 180;
    const east = dLng * M_PER_DEGREE * Math.cos((e.ObserverLat * Math.PI) / 180);
    if (Math.hypot(east, north) >= RELIEF_STEP_M) {
      this.walked.x += east;
      this.walked.z -= north;
      this.last = { lat: e.ObserverLat, lng: e.ObserverLong };
    }
    this.sampleTerrain(water);
    this.placeGround();
    const u = this.ground.material.uniforms;
    u.height!.value = this.data.height;
    u.radius!.value = this.data.radius;
    // En el mar, oleaje bajo.
    u.scale!.value = water ? 0.2 : 1;

    const key = `${this.walked.x.toFixed(2)}|${this.walked.z.toFixed(2)}|${water}|${this.groundKey}`;
    if (key === this.reliefKey) return;
    this.reliefKey = key;
    this.placeRocks(water);
  }

  /** Piedras ancladas al mundo, apoyadas en el relieve: dan escala y paralaje. */
  private placeRocks(water: boolean): void {
    this.rocks.visible = !water;
    if (water) return;
    const { height, distance, radius } = this.data;
    const matrix = new Matrix4();
    const cellX = Math.floor(this.walked.x / CELL_M);
    const cellZ = Math.floor(this.walked.z / CELL_M);
    let n = 0;
    for (let i = -CELL_RADIUS; i <= CELL_RADIUS; i += 1) {
      for (let j = -CELL_RADIUS; j <= CELL_RADIUS; j += 1) {
        const cx = cellX + i;
        const cz = cellZ + j;
        const random = (k: number) => {
          const s = Math.sin(cx * 127.1 + cz * 311.7 + k * 74.7) * 43758.5453;
          return s - Math.floor(s);
        };
        const x = (cx + random(1)) * CELL_M - this.walked.x;
        const z = (cz + random(2)) * CELL_M - this.walked.z;
        const d = Math.hypot(x, z);
        const amplitude = reliefAmplitude(d, height, distance, radius);
        const side = Math.min(0.15 + random(3) * 0.5, amplitude * 0.6);
        if (side <= 0.01) continue;
        const floorValue = amplitude * reliefShape(this.walked.x + x, this.walked.z + z, d).high;
        matrix.makeRotationY(random(4) * Math.PI * 2);
        matrix.scale(new Vector3(side, side * 0.7, side));
        matrix.setPosition(x, -surfacePoint(d, radius).drop + floorValue + this.rise(x, z), z);
        this.rocks.setMatrixAt(n, matrix);
        n += 1;
      }
    }
    this.rocks.count = n;
    this.rocks.instanceMatrix.needsUpdate = true;
  }

  /** Niebla por estar dentro de una nube, 0..1. */
  veil = 0;
  private feel = restFeel();
  private flown = 0;
  private daylight = 1;
  private readonly clouds = createClouds();
  private readonly landing = createLanding();
  /** Dónde cayó: el golpe se queda allí. Se apunta en el fotograma, ya hecho el último avance. */
  private landedAt: { lat: number; lng: number } | null = null;
  /** Tirón del turbo, 1 → 0. */
  private kick = 0;
  private wasTurbo = false;
  /** Con «reducir movimiento», sin sacudidas, tirones ni destellos. */
  private readonly calm = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  private readonly spray = createSpray();
  private overWater = false;

  /** Aterrizaje a `impact` m/s: sacude y levanta polvo. */
  land(impact: number): void {
    const strength = impactShake(impact);
    this.avatar.getObjectByName("body")!.userData.landed = strength;
    if (strength <= 0) return;
    this.feel.shake = Math.max(this.feel.shake, strength);
    this.landedAt = null;
    this.landing.hit(strength, !this.calm?.matches);
  }

  /** Estampido al pasar la velocidad del sonido. */
  boom(): void {
    this.feel.shake = 0.8;
    this.speedFx.shock();
  }

  /** La cámara de tercera persona, cada fotograma: retraso, alabeo, sacudida y FOV. */
  private frameCamera(dt: number, speed: number, turnRate: number): void {
    const e = this.state;
    if (dt <= 0 || e.HorizonMode) return;
    this.feel = stepFeel(
      this.feel,
      { speed, accel: (speed - this.flown) / dt, turnRate },
      dt,
    );
    this.flown = speed;
    const point = this.viewpoint();
    this.camera.position.copy(point);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.cameraTarget());
    this.kick *= Math.exp(-5 * dt);
    this.camera.translateZ(this.feel.surge + this.kick * 1.2);
    const jolt = this.calm?.matches ? 0 : this.feel.shake * 0.22;
    this.camera.translateX(jolt * Math.sin(this.clock * 47));
    this.camera.translateY(jolt * Math.sin(this.clock * 61));
    this.camera.rotateZ(-this.feel.bank * 0.45);
    this.camera.fov = e.WalkFov * speedFov(speed) * (1 + 0.16 * this.kick);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.sky.position.copy(this.camera.position);
    this.syncNearCamera();
  }

  private syncNearCamera(): void {
    this.nearCamera.position.copy(this.camera.position);
    this.nearCamera.quaternion.copy(this.camera.quaternion);
    this.nearCamera.fov = this.camera.fov;
    this.nearCamera.aspect = this.camera.aspect;
    this.nearCamera.updateProjectionMatrix();
    this.nearCamera.updateMatrixWorld();
  }

  private placeCamera(point: Vector3): void {
    const e = this.state;
    const height = point.y;
    this.camera.position.copy(point);
    this.camera.up.set(0, 1, 0);
    if (e.HorizonMode) {
      const h = (e.WalkHeading * Math.PI) / 180;
      const p = (e.WalkPitch * Math.PI) / 180;
      this.camera.lookAt(Math.sin(h) * Math.cos(p), height + Math.sin(p), -Math.cos(h) * Math.cos(p));
      this.camera.fov = verticalFov(e.FocalMm, this.camera.aspect);
    } else {
      this.camera.lookAt(this.cameraTarget());
      this.camera.fov = e.WalkFov;
    }
    const fov = this.camera.fov;
    const pitchAngle = this.pitchAngle();

    // El plano cercano se aleja cuanto permite la vista: así la profundidad
    // distingue a 40 km qué tapa el mar.
    const halfAngle = Math.atan(Math.tan((fov * Math.PI) / 360) * Math.hypot(1, this.camera.aspect));
    const downAngle = Math.min(Math.PI / 2, Math.max(0, -pitchAngle) + halfAngle);
    // El relieve sube como mucho media altura del ojo.
    let near = (0.35 * height * Math.max(Math.cos(halfAngle), 0.2)) / Math.sin(downAngle);
    let far = this.farthest;
    if (this.planet.farthest > 0) {
      far = Math.max(far, this.planet.farthest);
      // La profundidad no da para metros y millones de metros a la vez.
      near = Math.max(near, e.WalkAltitude * 0.02);
    }
    this.camera.near = Math.max(near, 0.2);
    this.camera.far = far * 1.2;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    this.sky.position.copy(this.camera.position);
    this.sky.scale.setScalar((this.camera.near + this.camera.far) / 2);
  }

  /** Cabeceo real de la cámara, en radianes. */
  private pitchAngle(): number {
    const dir = new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    return Math.asin(Math.min(Math.max(dir.y, -1), 1));
  }

  /** Personaje y luz cercana. */
  private placeForeground(day: number): void {
    const e = this.state;
    const { azimuth, elevation } = e.derived.SunAnglesGlobe as { azimuth: number; elevation: number };
    const az = (azimuth * Math.PI) / 180;
    const el = ((elevation + apparentRefraction(elevation)) * Math.PI) / 180;
    const toSun = new Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
    const sunIntensity = e.ShowSun && el > 0 ? 0.4 + Math.sin(el) * 2.6 : 0;
    this.nearSun.position.copy(toSun).multiplyScalar(30);
    this.nearSun.intensity = sunIntensity;
    // Con el Sol bajo, la luz directa llega anaranjada.
    this.nearSun.color.set("#ffffff").lerp(new Color("#ff9a55"), twilight(elevation));
    this.sunLight.color.copy(this.nearSun.color);
    this.nearAmbient.intensity = 0.35 + day * 0.8;
    this.nearFill.intensity = 0.22 + day * 0.55;
    this.sunLight.position.copy(toSun);
    this.sunLight.intensity = sunIntensity * 0.6;
    this.ambient.intensity = 0.4 + day * 0.9;

    this.avatar.visible = !e.HorizonMode;
    this.avatar.position.set(0, this.feetHeight(), 0);
    this.avatar.rotation.y = (-this.heroYaw * Math.PI) / 180;
    this.laser.visible = this.laserOn;
    this.shadow.visible = !e.HorizonMode && this.submerged === 0;

    this.daylight = day;
    (this.ground.material.uniforms.sunDir!.value as Vector3).copy(toSun);
    this.syncNearCamera();
  }

  /** Cada fotograma: postura, capa, estela, giro del héroe y disparo. */
  animate(dt: number, pose: Pose & { forward: number; strafe: number }): void {
    this.clock += dt;
    const e = this.state;
    const turbo = pose.turbo === true;
    const speed = pose.phase === "fly" ? (pose.speed ?? 0) : 0;
    // La figura solo se vuelve al avanzar o disparar; la cámara orbita libre.
    if (!this.heroYawReady) {
      this.heroYaw = e.WalkHeading;
      this.heroYawReady = true;
    }
    const turn = turnHero(
      { yaw: this.heroYaw, heading: e.WalkHeading, phase: pose.phase ?? "walk", forward: pose.forward, strafe: pose.strafe, laser: this.laserOn },
      dt,
    );
    this.heroYaw = turn.yaw;
    this.frameCamera(dt, speed, turn.rate);
    // El cabeceo de quien flota se ve en la figura, fotograma a fotograma.
    if (this.submerged > 0) this.avatar.position.y = this.feetHeight();
    // La escena va con el héroe: el golpe se aleja lo que él se mueve.
    this.landedAt ??= { lat: e.ObserverLat, lng: e.ObserverLong };
    const metres = (PLANET_RADIUS_M * Math.PI) / 180;
    this.landing.group.position.set(
      wrapLng(this.landedAt.lng - e.ObserverLong) * metres * Math.cos((e.ObserverLat * Math.PI) / 180),
      0,
      (e.ObserverLat - this.landedAt.lat) * metres,
    );
    this.landing.update(dt);
    if (this.stepSampling(SAMPLING_BUDGET_MS)) {
      // La altura pudo cambiar mientras tanto: si toca otra malla, se encarga ya.
      this.buildGround();
      if (this.pending) this.sampleTerrain(this.water);
      this.placeGround();
    }
    const water = this.ground.material.uniforms;
    water.time!.value = this.clock;
    const trail = pose.phase === "fly" && !e.HorizonMode ? wake(Math.abs(speed), e.WalkAltitude) : { strength: 0, length: 0 };
    const course = (e.WalkHeading * Math.PI) / 180;
    (water.wake!.value as Vector4).set(Math.sin(course), -Math.cos(course), trail.strength, trail.length);
    this.splashLeft = Math.max(0, this.splashLeft - dt);
    if (this.splashLeft > 0) this.spray.update(dt, course, 1, this.splashPower);
    else this.spray.update(dt, course, this.overWater ? trail.strength : 0);
    this.clouds.group.visible = !e.HorizonMode && e.ShowClouds;
    this.veil = this.clouds.group.visible ? this.clouds.update(e.ObserverLat, e.ObserverLong, this.camera.position.y, this.daylight) : 0;
    poseHero(this.avatar, { ...pose, pitch: e.WalkPitch, firing: this.laserOn, speed, bank: this.feel.bank * 1.4 + (pose.phase === "fly" ? pose.strafe * 0.35 : 0) }, dt, this.clock);
    this.avatar.rotation.y = (-this.heroYaw * Math.PI) / 180;
    this.updateLaser(dt, this.laserOn ? this.computeAim() : null);
    // Al meter el turbo en vuelo: tirón de cámara y destello.
    const pushing = turbo && pose.phase === "fly" && pose.soaring;
    if (pushing && !this.wasTurbo && !this.calm?.matches) {
      this.kick = 1;
      this.speedFx.kick();
    }
    this.wasTurbo = pushing;
    this.speedFx.update(dt, {
      sound: soundSpeed(e.WalkAltitude),
      flying: pose.phase === "fly" && pose.soaring,
      turbo,
      speed,
      time: this.clock,
    });
  }

  /**
   * Rayo del centro de la cámara (a donde mira el ratón o el joystick derecho)
   * contra el suelo curvo. El láser va siempre recto desde los
   * ojos del héroe hasta ese punto; si no toca nada, sigue hacia el cielo.
   */
  private computeAim(): { point: Vector3; info: AimInfo } | null {
    const ray = new Raycaster();
    this.camera.updateMatrixWorld();
    ray.setFromCamera(new Vector2(0, 0), this.camera);
    const { origin, direction } = ray.ray;
    const ground = intersectGround(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: direction.x, y: direction.y, z: direction.z },
      this.data.radius,
      Math.min(AIM_MAX_M, this.camera.far * 0.92),
    );
    const sky = Math.min(AIM_SKY_M, this.camera.far * 0.5);
    const info = pickAim(ground, sky);
    let point: Vector3;
    if (info.kind === "ground" && ground) {
      point = new Vector3(ground.point.x, ground.point.y, ground.point.z);
    } else {
      const far = pointAt(
        { x: origin.x, y: origin.y, z: origin.z },
        { x: direction.x, y: direction.y, z: direction.z },
        sky,
      );
      point = new Vector3(far.x, far.y, far.z);
    }
    // La distancia que se enseña es sobre el terreno, desde el observador; la
    // altura, sobre el suelo que tiene debajo el punto (0 si es el suelo).
    const shown = info.kind === "sky" ? 0 : Math.hypot(point.x, point.z);
    const height =
      info.kind === "sky" ? 0 : Math.max(0, point.y - groundHeight(point.x, point.z, this.data.radius));
    return { point, info: { ...info, distance: shown, height } };
  }

  /** Cada ojo lanza su rayo recto al punto apuntado: convergen justo en él. */
  private orientLaser(point: Vector3, reach: number): void {
    const body = this.avatar.getObjectByName("body")!;
    this.avatar.updateMatrixWorld(true);
    const toBody = body.matrixWorld.clone().invert();
    const beat = 1 + 0.25 * Math.sin(this.shot * 38);
    for (const beam of this.laser.children) {
      if (beam.userData.side === undefined) continue;
      const eye = new Vector3(beam.userData.side * HERO_EYES.apart, HERO_EYES.y - HERO_PIVOT, HERO_EYES.z);
      const dir = point.clone().sub(body.localToWorld(eye.clone()));
      const length = dir.length();
      if (length < 1e-6) continue;
      beam.position.copy(eye);
      beam.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), dir.transformDirection(toBody).normalize());
      beam.scale.set(beat, beat, Math.max(length * reach, 0.001));
    }
  }

  private updateLaser(dt: number, aim: { point: Vector3; info: AimInfo } | null): void {
    this.shot = this.laserOn ? this.shot + dt : 0;
    // El rayo sale disparado, con un fogonazo, y después late.
    const reach = Math.min(1, this.shot / 0.18);
    this.laser.visible = this.laserOn && aim !== null;
    this.flash.visible = this.laserOn && this.shot < 0.3;
    if (this.flash.visible) {
      this.flash.scale.setScalar(1 + this.shot * 8);
      (this.flash.material as MeshBasicMaterial).opacity = Math.max(0, 1 - this.shot / 0.3);
    }
    if (!this.laserOn || !aim) {
      this.impact.visible = false;
      this.publishAim(null);
      return;
    }
    this.impact.visible = true;
    const { point, info } = aim;
    this.orientLaser(point, reach);
    this.impact.position.copy(point);
    this.impact.lookAt(this.camera.position);
    // El fogonazo crece con la distancia para seguir viéndose a kilómetros.
    const span = point.distanceTo(this.camera.position);
    const size = Math.min(Math.max(span * 0.015, 1), 36) * (info.kind === "sky" ? 1.4 : 1);
    this.impact.scale.setScalar(size);
    this.publishAim(info);
  }

  renderScene(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
    if (this.state.HorizonMode) return;
    renderer.autoClear = false;
    renderer.clearDepth();
    // El héroe va en otra pasada: lo que está bajo el agua se recorta aquí.
    if (this.submerged > 0) renderer.clippingPlanes = [WATERLINE];
    renderer.render(this.foreground, this.nearCamera);
    renderer.clippingPlanes = [];
    renderer.autoClear = true;
  }

  drawLines(canvas: HTMLCanvasElement, width: number, high: number, ratio: number): void {
    const widthPx = Math.max(1, Math.round(width * ratio));
    const heightPx = Math.max(1, Math.round(high * ratio));
    if (canvas.width !== widthPx) canvas.width = widthPx;
    if (canvas.height !== heightPx) canvas.height = heightPx;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, high);
    // El horizonte dibujado es solo de la vista periscópica (sus ojos,
    // prismáticos, telescopio) y solo el geométrico, teselado estilo cyberwave.
    if (!this.state.HorizonMode) return;
    const view = shapeView(
      {
        shape: this.state.WorldShape,
        lat: this.state.ObserverLat,
        lng: this.state.ObserverLong,
        heading: this.state.WalkHeading,
      },
      this.state.WalkAltitude,
      refractionAt(this.state.Refraction, this.state.WalkAltitude, this.state.Pressure, this.state.Temperature),
    );
    drawHorizon(ctx, width, high, {
      fovDeg: this.camera.fov,
      pitchRad: this.pitchAngle(),
      headingDeg: this.state.WalkHeading,
      geometricDip: view.geometricDip,
    });
  }

  resize(width: number, high: number): void {
    this.camera.aspect = width / high;
    this.refresh();
  }

  dispose(): void {
    this.disposed = true;
    this.foreground.traverse((object) => {
      const mesh = object as Partial<Mesh<BufferGeometry, MeshStandardMaterial>> & { userData?: { shared?: boolean } };
      // El esqueleto es de este clon, con su textura de huesos.
      (object as Partial<SkinnedMesh>).skeleton?.dispose();
      // El GLB realista se cachea y se clona: sus geometrías y materiales siguen vivos.
      if (mesh.userData?.shared) return;
      mesh.geometry?.dispose();
      mesh.material?.dispose();
    });
    this.foreground.clear();
    for (const point of [this.sunDirection, this.moonValue]) {
      point.geometry.dispose();
      (point.material as ShaderMaterial).dispose();
    }
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.rocks.geometry.dispose();
    (this.rocks.material as MeshLambertMaterial).dispose();
    this.rocks.dispose();
    this.impact.traverse((object) => {
      const { geometry, material } = object as Partial<Mesh<BufferGeometry, MeshBasicMaterial>>;
      geometry?.dispose();
      material?.dispose();
    });
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.sampling = null;
    this.pending?.geometry.dispose();
    // Texturas y mapas de sombra no se liberan solos.
    this.clouds.dispose();
    this.planet.dispose();
    this.spray.dispose();
    this.landing.dispose();
    this.nearSun.shadow.dispose();
    this.scene.clear();
  }
}

/** Fogonazo y anillo del punto al que llega el láser; siempre por delante. */
function createImpact(): Group {
  const group = new Group();
  group.name = "impact";
  const glow = new Mesh(
    new SphereGeometry(0.11, 12, 8),
    new MeshBasicMaterial({ color: 0xffd9c7, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }),
  );
  const ring = new Mesh(
    new RingGeometry(0.24, 0.34, 32),
    new MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.9, side: DoubleSide, depthTest: false, depthWrite: false }),
  );
  glow.renderOrder = 20;
  ring.renderOrder = 20;
  group.add(glow, ring);
  group.visible = false;
  return group;
}

