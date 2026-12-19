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

import { createHero, createLaser, HERO_PIVOT, poseHero, type Pose } from "./hero";
import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from "three";
import {
  refractionCoefficient,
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
import { EYE_HEIGHT_M } from "../core/walker";
import { apparentRefraction } from "../core/physics";
import type { SimState } from "../sim/state";
import { groundAt, offsetPoint } from "../core/local-terrain";
import { createLuminary, currentTerrain, isWaterAt, terrainVersion } from "./sky";
import { drawHorizon } from "./horizon";

const RINGS = 220;
const SECTORS = 360;
/** Acimut de cada objetivo (grados): separados para que no se tapen. */
export const TARGET_AZIMUTH = [0, 3] as const;
/** A partir de esta altura el objetivo se dibuja como montaña, no como mira. */
const MOUNTAIN_HEIGHT = 150;
const M_PER_DEGREE = 111_320;
/** Lado de la celda de piedras (m) y celdas a cada lado del observador. */
const CELL_M = 11;
const CELL_RADIUS = 14;
/** Andado mínimo (m) para volver a calcular el relieve. */
const RELIEF_STEP_M = 0.05;
/** Con elevación real: hasta dónde se dibuja y cuánto se anda antes de remuestrear. */
const TERRAIN_REACH_M = 350_000;
const RESAMPLE_M = 25;
/** Distancia y altura de la cámara en tercera persona, en metros. */
const CAMERA_DISTANCE = 8;
const CAMERA_HEIGHT = 2.5;
/** Personaje: radio y centro del cuerpo y de la cabeza sobre sus pies. */
const TORSO = { radius: 0.34, bottom: 0.43, high: 1.47 } as const;
/** Alcance dibujado de la mirada láser. */
const LASER_M = 120;
const HEAD = { radius: 0.23, middle: 1.97 } as const;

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
void main() {
  float h = clamp(normalize(vDir).y, 0.0, 1.0);
  gl_FragColor = vec4(mix(horizonColor, zenith, pow(h, 0.45)), 1.0);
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
varying float vDistance;
varying float vShade;
varying vec2 vWorld;
varying vec2 vSurface;
varying float vSlope;
void main() {
  float d = length(position.xz - shift);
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
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, position.y + amplitude * high, position.z, 1.0);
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
  gl_FragColor = vec4(mix(near, far, t * t * 0.8), 1.0);
  #include <colorspace_fragment>
}
`;

export class Landscape {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 1, 100_000);
  /** Lo que está a unos metros: personaje, gnomon y su sombra. */
  private readonly foreground = new Scene();
  private readonly nearCamera = new PerspectiveCamera(50, 1, 0.1, 600);
  private readonly avatar = createHero();
  private readonly laser = createLaser(LASER_M);
  /** Lo enciende la escena. */
  laserOn = false;
  /** Segundos desde el disparo, para la animación. */
  private shot = 0;
  private clock = 0;
  /** Giro extra de la figura (grados): hacia donde salta. */
  private turn = 0;
  private readonly flash = new Mesh(new SphereGeometry(0.09, 12, 8), new MeshBasicMaterial({ color: 0xffd0c0, transparent: true, depthWrite: false }));
  private readonly gnomon = new Mesh(new BoxGeometry(0.07, 2, 0.07), new MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.9 }));
  private readonly shadow = new Mesh(new CircleGeometry(FLAT_RADIUS_M, 48), new ShadowMaterial({ opacity: 0.45 }));
  private readonly nearSun = new DirectionalLight(0xfff4e0, 1);
  private readonly nearAmbient = new AmbientLight(0x8899bb, 0.9);
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly ground: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly targetGroups = [new Group(), new Group()] as const;
  private readonly sunDirection = createLuminary("sun", 16);
  private readonly moonValue = createLuminary("moon", 12);
  private readonly sunLight = new DirectionalLight(0xfff4e0, 1.6);
  private readonly ambient = new AmbientLight(0x8899bb, 1.1);
  private data: ViewData;
  private groundKey = "";
  /** Malla lisa: caída por curvatura y posición de cada vértice sin el terreno. */
  private smooth = new Float32Array(0);
  private sampled = "";
  /** Dónde estaba el personaje al muestrear el terreno (m, este y sur). */
  private sampledAt = { x: 0, z: 0 };
  private targetsKey = "";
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
        uniforms: { zenith: { value: new Color() }, horizonColor: { value: new Color() } },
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
    this.scene.add(this.sky, this.ground, this.sunLight, this.ambient, ...this.targetGroups, this.sunDirection, this.moonValue, this.rocks);

    const shadowSettings = this.nearSun.shadow;
    this.nearSun.castShadow = true;
    shadowSettings.mapSize.set(2048, 2048);
    Object.assign(shadowSettings.camera, { near: 0.5, far: 80, left: -14, right: 14, top: 14, bottom: -14 });
    shadowSettings.bias = -0.0005;
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.receiveShadow = true;
    this.gnomon.castShadow = true;
    this.avatar.getObjectByName("body")!.add(this.laser);
    this.laser.add(this.flash);
    this.flash.visible = false;
    this.foreground.add(this.nearSun, this.nearAmbient, this.avatar, this.gnomon, this.shadow);
  }

  private computeView(height: number): ViewData {
    const e = this.state;
    const view = viewData(height, refractionCoefficient(e.Refraction, e.Pressure, e.Temperature));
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
    ground.daylight!.value = light;
    ground.snowline!.value = Math.max(300, 5200 - 60 * Math.abs(this.state.ObserverLat));
    ground.reach!.value = this.data.distance;

    this.buildGround();
    this.applyRelief(water);
    this.buildTargets();
    this.placeCamera(point);
    this.placeBodies();
    this.placeForeground(day);
  }

  /** Altura de los pies del personaje: 0 en el suelo, la del vuelo si sube. */
  private feetHeight(): number {
    return Math.max(0, this.state.WalkAltitude - EYE_HEIGHT_M);
  }

  /** Posición de la cámara: en los ojos, o detrás y por encima del personaje. */
  private viewpoint(): Vector3 {
    const e = this.state;
    if (e.HorizonMode) return new Vector3(0, e.WalkAltitude, 0);
    const h = (e.WalkHeading * Math.PI) / 180;
    const p = (e.WalkPitch * Math.PI) / 180;
    const behind = CAMERA_DISTANCE * Math.cos(p);
    const high = this.feetHeight() + CAMERA_HEIGHT + CAMERA_DISTANCE * Math.sin(p);
    return new Vector3(-Math.sin(h) * behind, Math.max(high, 0.3), Math.cos(h) * behind);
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
    if (key === this.groundKey) return;
    this.groundKey = key;

    const first = height * 0.1;
    const last = Math.max(distance * 1.6 + 2000, currentTerrain() ? TERRAIN_REACH_M : 0);
    const ratio = (last / first) ** (1 / (RINGS - 1));
    const distanceList = [0, distance];
    for (let i = 0; i < RINGS; i += 1) distanceList.push(first * ratio ** i);
    distanceList.sort((a, b) => a - b);

    const columns = SECTORS + 1;
    const positions = new Float32Array(distanceList.length * columns * 3);
    const indexList: number[] = [];
    distanceList.forEach((d, i) => {
      const p = surfacePoint(d, radius);
      for (let j = 0; j < columns; j += 1) {
        const a = (j / SECTORS) * Math.PI * 2;
        const v = i * columns + j;
        positions.set([p.ahead * Math.sin(a), -p.drop, -p.ahead * Math.cos(a)], v * 3);
        if (i > 0 && j > 0) {
          const before = v - columns;
          // Cara visible hacia arriba.
          indexList.push(before - 1, v, v - 1, before - 1, before, v);
        }
      }
    });
    this.ground.geometry.dispose();
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("surface", new BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
    geometry.setIndex(indexList);
    this.ground.geometry = geometry;
    this.smooth = positions.slice();
    this.sampled = "";
    this.farthest = last;
  }

  /**
   * Da a cada vértice la cota real de su latitud y longitud. Entre dos muestreos
   * la malla se desplaza con lo andado, que es mucho más barato.
   */
  private sampleTerrain(water: boolean): void {
    const terrain = currentTerrain();
    const moved = Math.hypot(this.walked.x - this.sampledAt.x, this.walked.z - this.sampledAt.z);
    const key = `${this.groundKey}|${terrain ? terrainVersion() : water}`;
    // Desde lo alto y deprisa no hace falta repetir el muestreo tan a menudo.
    if (key === this.sampled && moved < Math.max(RESAMPLE_M, this.state.WalkAltitude)) return;
    this.sampled = key;
    this.sampledAt = { ...this.walked };

    const { ObserverLat: lat, ObserverLong: lng } = this.state;
    const base = terrain ? groundAt(terrain, lat, lng).height : 0;
    const geometry = this.ground.geometry;
    const position = geometry.getAttribute("position") as BufferAttribute;
    const surface = geometry.getAttribute("surface") as BufferAttribute;
    // Se muestrea un sector de cada dos y el de en medio se interpola: la mitad
    // de coste, y a esa separación el terreno no cambia tanto.
    const columns = SECTORS + 1;
    const water1 = water ? 1 : 0;
    for (let start = 0; start < position.count; start += columns) {
      for (let j = 0; j < columns; j += 2) {
        const v = start + j;
        const x = this.smooth[v * 3]!;
        const z = this.smooth[v * 3 + 2]!;
        if (!terrain) {
          surface.setXY(v, water1, 0);
          continue;
        }
        const p = offsetPoint(lat, lng, (Math.atan2(x, -z) * 180) / Math.PI, Math.hypot(x, z));
        const g = groundAt(terrain, p.lat, p.lng);
        position.setY(v, this.smooth[v * 3 + 1]! + g.height - base);
        surface.setXY(v, g.water ? 1 : 0, g.height);
      }
      for (let j = 1; j < columns; j += 2) {
        const v = start + j;
        if (terrain) position.setY(v, (position.getY(v - 1) + position.getY(v + 1)) / 2);
        surface.setXY(v, (surface.getX(v - 1) + surface.getX(v + 1)) / 2, (surface.getY(v - 1) + surface.getY(v + 1)) / 2);
      }
    }
    position.needsUpdate = true;
    surface.needsUpdate = true;
    geometry.computeVertexNormals();
  }

  /** Cota bajo un punto a `x` m al este y `z` al sur, respecto al personaje. */
  private rise(x: number, z: number): number {
    const terrain = currentTerrain();
    if (!terrain) return 0;
    const { ObserverLat: lat, ObserverLong: lng } = this.state;
    const p = offsetPoint(lat, lng, (Math.atan2(x, -z) * 180) / Math.PI, Math.hypot(x, z));
    return groundAt(terrain, p.lat, p.lng).height - groundAt(terrain, lat, lng).height;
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
    const shift = { x: this.walked.x - this.sampledAt.x, z: this.walked.z - this.sampledAt.z };
    // El suelo bajo los pies queda siempre a cota cero.
    this.ground.position.set(-shift.x, -this.rise(-shift.x, -shift.z), -shift.z);
    const u = this.ground.material.uniforms;
    (u.walked!.value as Vector2).set(this.sampledAt.x, this.sampledAt.z);
    (u.shift!.value as Vector2).set(shift.x, shift.z);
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

  private targetList(): Array<{ distance: number; high: number }> {
    const e = this.state;
    return [
      { distance: e.TargetDistance, high: e.TargetHeight },
      { distance: e.Target2Distance, high: e.Target2Height },
    ];
  }

  /** Cada objetivo se planta en la superficie curva, inclinado con la vertical local. */
  private buildTargets(): void {
    const { radius } = this.data;
    const list = this.targetList();
    const key = `${radius.toFixed(0)}|${list.map((o) => `${o.distance}:${o.high}`).join("|")}`;
    if (key === this.targetsKey) return;
    this.targetsKey = key;

    list.forEach(({ distance, high }, i) => {
      const group = this.targetGroups[i]!;
      clearGroup(group);
      group.visible = distance > 0;
      if (distance <= 0) return;

      if (high >= MOUNTAIN_HEIGHT) {
        const mountain = new Mesh(new ConeGeometry(high * 1.5, high, 48), new MeshLambertMaterial({ color: 0x7a6a52 }));
        mountain.position.y = high / 2;
        group.add(mountain);
      } else {
        // Mira de diez tramos rojos y blancos: cada uno es un décimo de la altura.
        const segment = high / 10;
        for (let t = 0; t < 10; t += 1) {
          const box = new Mesh(
            new BoxGeometry(high * 0.08, segment, high * 0.08),
            new MeshLambertMaterial({ color: t % 2 === 0 ? 0xd8432f : 0xf4f4f4 }),
          );
          box.position.y = segment * (t + 0.5);
          group.add(box);
        }
      }

      const az = (TARGET_AZIMUTH[i]! * Math.PI) / 180;
      const p = surfacePoint(distance, radius);
      group.position.set(p.ahead * Math.sin(az), -p.drop, -p.ahead * Math.cos(az));
      const tilt = Math.sin(p.angle);
      const up = new Vector3(Math.sin(az) * tilt, Math.cos(p.angle), -Math.cos(az) * tilt);
      group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), up);
    });
  }

  /** Rumbo y distancia del punto del suelo que está bajo el puntero. */
  pick(x: number, y: number): { bearing: number; distance: number } | null {
    const ray = new Raycaster();
    this.camera.updateMatrixWorld();
    this.ground.updateMatrixWorld();
    ray.setFromCamera(new Vector2(x, y), this.camera);
    const hit = ray.intersectObject(this.ground)[0];
    if (!hit) return null;
    return { bearing: (Math.atan2(hit.point.x, -hit.point.z) * 180) / Math.PI, distance: Math.hypot(hit.point.x, hit.point.z) };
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
      this.camera.lookAt(0, this.feetHeight() + 1.9, 0);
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
    for (const { distance, high } of this.targetList()) {
      if (distance <= 0) continue;
      near = Math.min(near, distance * 0.5);
      far = Math.max(far, distance + high * 2);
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

  /** Personaje, gnomon y luz cercana. */
  private placeForeground(day: number): void {
    const e = this.state;
    const { azimuth, elevation } = e.derived.SunAnglesGlobe as { azimuth: number; elevation: number };
    const az = (azimuth * Math.PI) / 180;
    const el = ((elevation + apparentRefraction(elevation)) * Math.PI) / 180;
    const toSun = new Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
    const sunIntensity = e.ShowSun && el > 0 ? 0.4 + Math.sin(el) * 2.6 : 0;
    this.nearSun.position.copy(toSun).multiplyScalar(30);
    this.nearSun.intensity = sunIntensity;
    this.nearAmbient.intensity = 0.35 + day * 0.8;
    this.sunLight.position.copy(toSun);
    this.sunLight.intensity = sunIntensity * 0.6;
    this.ambient.intensity = 0.4 + day * 0.9;

    this.avatar.visible = !e.HorizonMode;
    this.avatar.position.set(0, this.feetHeight(), 0);
    // Al disparar se pone de medio perfil: de espaldas los rayos no se verían.
    const turned = this.laserOn ? 55 : 0;
    this.avatar.rotation.y = (-(e.WalkHeading + turned + this.turn) * Math.PI) / 180;
    this.laser.visible = this.laserOn;
    // La mirada sigue a la vista: WalkPitch positivo mira arriba.
    this.laser.rotation.x = (e.WalkPitch * Math.PI) / 180 - this.avatar.getObjectByName("body")!.rotation.x;
    // El gnomon (2 m) está clavado en el mundo: al andar se queda atrás.
    this.gnomon.position.set(1.6 - this.walked.x, 1, -5 - this.walked.z);
    this.gnomon.visible = !e.HorizonMode;
    this.shadow.visible = !e.HorizonMode;

    this.nearCamera.position.copy(this.camera.position);
    this.nearCamera.quaternion.copy(this.camera.quaternion);
    this.nearCamera.fov = this.camera.fov;
    this.nearCamera.aspect = this.camera.aspect;
    this.nearCamera.updateProjectionMatrix();
    this.nearCamera.updateMatrixWorld();
  }

  /** Cada fotograma: postura, capa y disparo. */
  animate(dt: number, pose: Pose & { turn: number }): void {
    this.clock += dt;
    poseHero(this.avatar, pose, dt, this.clock);
    if (pose.turn !== this.turn) {
      this.turn = pose.turn;
      this.refresh();
    }
    const e = this.state;
    this.laser.rotation.x = (e.WalkPitch * Math.PI) / 180 - this.avatar.getObjectByName("body")!.rotation.x;
    this.shot = this.laserOn ? this.shot + dt : 0;
    // El rayo sale disparado, con un fogonazo, y después late.
    const reach = Math.min(1, this.shot / 0.18);
    this.laser.scale.z = Math.max(reach, 0.001);
    const beat = 1 + 0.25 * Math.sin(this.shot * 38);
    for (const beam of this.laser.children) if (beam !== this.flash) beam.scale.set(beat, 1, beat);
    this.flash.visible = this.laserOn && this.shot < 0.3;
    this.flash.scale.setScalar(1 + this.shot * 8);
    (this.flash.material as MeshBasicMaterial).opacity = Math.max(0, 1 - this.shot / 0.3);
  }

  renderScene(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
    if (this.state.HorizonMode) return;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.foreground, this.nearCamera);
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
    drawHorizon(ctx, width, high, {
      fovDeg: this.camera.fov,
      pitchRad: this.pitchAngle(),
      headingDeg: this.state.WalkHeading,
      geometricDip: this.data.geometricDip,
      refractedDip: this.data.refractedDip,
      // El nivel del ojo y su rótulo solo tienen sentido mirando por los ojos.
      ...(this.state.HorizonMode ? { eyeLevelLabel: "0°" } : {}),
    });
    if (!this.state.HorizonMode) this.cutOutCharacter(ctx, width, high);
  }

  /** Borra de las líneas la silueta del personaje, que va por delante de ellas. */
  private cutOutCharacter(ctx: CanvasRenderingContext2D, width: number, high: number): void {
    const focal = high / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const body = this.avatar.getObjectByName("body")!;
    this.avatar.updateMatrixWorld(true);
    const project = (y: number) => {
      const v = body.localToWorld(new Vector3(0, y - HERO_PIVOT, 0)).applyMatrix4(this.camera.matrixWorldInverse);
      const background = -v.z;
      v.applyMatrix4(this.camera.projectionMatrix);
      return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * high, scaleName: background > 0 ? focal / background : 0 };
    };
    const bottom = project(TORSO.bottom);
    const up = project(TORSO.high);
    const head = project(HEAD.middle);
    if (!bottom.scaleName || !up.scaleName) return;
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = ctx.fillStyle = "#000";
    ctx.lineCap = "round";
    ctx.lineWidth = 2 * TORSO.radius * up.scaleName;
    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y);
    ctx.lineTo(up.x, up.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(head.x, head.y, HEAD.radius * head.scaleName, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  resize(width: number, high: number): void {
    this.camera.aspect = width / high;
    this.refresh();
  }

  dispose(): void {
    for (const group of this.targetGroups) clearGroup(group);
    this.foreground.traverse((object) => {
      const { geometry, material } = object as Partial<Mesh<BufferGeometry, MeshStandardMaterial>>;
      geometry?.dispose();
      material?.dispose();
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
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.scene.clear();
  }
}

function clearGroup(group: Group): void {
  for (const child of [...group.children]) {
    const mesh = child as Mesh<BufferGeometry, MeshLambertMaterial>;
    mesh.geometry.dispose();
    mesh.material.dispose();
    group.remove(mesh);
  }
}
