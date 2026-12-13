/**
 * paseo.ts — primera persona (modo Explorar).
 *
 * Escena aparte, en metros y centrada en el observador: en la escena orbital
 * 1 unidad son 1000 km y aquí 1 unidad es 1 m, así que no pueden compartir
 * cámara ni plano lejano.
 *
 * El Sol es una luz direccional de verdad (`DirectionalLight`) con sombras
 * suaves PCF: el gnomon proyecta su sombra y el suelo recibe la penumbra. La
 * luna es la luz secundaria, con la fracción iluminada de su fase. El suelo es
 * un plano grande con textura procedural y recibe la luz; el agua se distingue
 * consultando el mapa en el punto del observador.
 */

import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Points,
  type WebGLRenderer,
} from "three";
import { latLngToScene } from "../core/geometria-mundo";
import { RADIUS_FE, moonLitFraction } from "../core/astro";
import type { Estado } from "../sim/estado";
import { crearLuminaria, esAguaEn } from "./cielo";

const RADIO_TIERRA_M = 6371000;
const clamp = (x: number, min: number, max: number) => Math.min(Math.max(x, min), max);

/** Base tangente en el observador, en coordenadas del modelo (km, z arriba). */
function baseTangente(forma: Estado["WorldShape"], lat: number, lng: number) {
  const paso = 0.01;
  const o = latLngToScene(forma, RADIUS_FE, lat, lng);
  const nortePunto = latLngToScene(forma, RADIUS_FE, Math.min(lat + paso, 90), lng);
  const estePunto = latLngToScene(forma, RADIUS_FE, lat, lng + paso);
  const unit = (v: number[]) => {
    const l = Math.hypot(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0) || 1;
    return [(v[0] ?? 0) / l, (v[1] ?? 0) / l, (v[2] ?? 0) / l];
  };
  const norte = unit([nortePunto[0] - o[0], nortePunto[1] - o[1], nortePunto[2] - o[2]]);
  const este = unit([estePunto[0] - o[0], estePunto[1] - o[1], estePunto[2] - o[2]]);
  const arriba = forma === "sphere" ? unit(o) : [0, 0, 1];
  return { norte, este, arriba };
}

/** Dirección del cuerpo en el marco local de three (x este, y arriba, z sur). */
function direccionLocal(azimut: number, elevacion: number, base: ReturnType<typeof baseTangente>): Vector3 {
  const h = (azimut * Math.PI) / 180;
  const p = (elevacion * Math.PI) / 180;
  const c = Math.cos(p);
  const s = Math.sin(p);
  const x = base.este[0]! * c * Math.cos(h) + base.norte[0]! * c * Math.sin(h) + base.arriba[0]! * s;
  const y = base.este[1]! * c * Math.cos(h) + base.norte[1]! * c * Math.sin(h) + base.arriba[1]! * s;
  const z = base.este[2]! * c * Math.cos(h) + base.norte[2]! * c * Math.sin(h) + base.arriba[2]! * s;
  // modelo (x, y, z) → three (x, z, −y)
  return new Vector3(x, z, -y).normalize();
}

const CIELO_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CIELO_FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform vec3 colorCenit;
uniform vec3 colorHorizonte;
uniform vec3 solDir;
uniform vec3 solColor;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 color = mix(colorHorizonte, colorCenit, pow(h, 0.55));
  float haciaSol = max(dot(d, normalize(solDir)), 0.0);
  // Halo del sol: la atmósfera, no un foco. Dos lóbulos, uno ancho y otro fino.
  color += solColor * pow(haciaSol, 16.0) * 0.6;
  color += solColor * pow(haciaSol, 3.0) * 0.09;
  gl_FragColor = vec4(color, 1.0);
}
`;

/** Textura de hierba/tierra procedural: manchas y motas, sin depender de assets. */
function texturaSuelo(): CanvasTexture {
  const n = 256;
  const lienzo = document.createElement("canvas");
  lienzo.width = n;
  lienzo.height = n;
  const ctx = lienzo.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(n, n);
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const i = (y * n + x) * 4;
        const grano = Math.random() * 0.18;
        const mancha = 0.5 + 0.5 * Math.sin(x * 0.05 + Math.sin(y * 0.03) * 2) * Math.cos(y * 0.04);
        const v = 0.78 + grano - mancha * 0.12;
        img.data[i] = 122 * v;
        img.data[i + 1] = 148 * v;
        img.data[i + 2] = 84 * v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const textura = new CanvasTexture(lienzo);
  textura.colorSpace = SRGBColorSpace;
  textura.wrapS = RepeatWrapping;
  textura.wrapT = RepeatWrapping;
  textura.repeat.set(900, 900);
  return textura;
}

export class Paseo {
  readonly escena = new Scene();
  readonly camara = new PerspectiveCamera(62, 1, 0.1, 14000);
  private readonly sol = new DirectionalLight(0xfff4e0, 1);
  private readonly luna = new DirectionalLight(0xb3ccff, 0.08);
  private readonly ambiental = new AmbientLight(0x8899bb, 0.25);
  private readonly hemisferio = new HemisphereLight(0x9fc3ff, 0x2b2a22, 0.55);
  private readonly suelo: Mesh;
  private readonly materialSuelo: MeshStandardMaterial;
  private readonly gnomon: Mesh;
  private readonly cielo: Mesh;
  private readonly solDisco: Points = crearLuminaria("sun", 16);
  private readonly lunaDisco: Points = crearLuminaria("moon", 12);

  constructor(
    private readonly estado: Estado,
    private readonly renderer: WebGLRenderer,
  ) {
    // Cielo nocturno de fondo por si la cámara mira fuera de la cúpula.
    this.escena.background = new Color("#0a1020");
    // La niebla funde el suelo con el horizonte: sin ella el plano acaba en raya.
    this.escena.fog = new Fog(new Color("#a8c4e0"), 350, 2600);

    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(2048, 2048);
    this.sol.shadow.camera.near = 0.5;
    this.sol.shadow.camera.far = 700;
    this.sol.shadow.camera.left = -30;
    this.sol.shadow.camera.right = 30;
    this.sol.shadow.camera.top = 30;
    this.sol.shadow.camera.bottom = -30;
    this.sol.shadow.bias = -0.0005;
    this.sol.shadow.radius = 4;
    this.escena.add(this.sol, this.sol.target, this.luna, this.luna.target, this.ambiental, this.hemisferio);

    this.materialSuelo = new MeshStandardMaterial({
      map: texturaSuelo(),
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0,
    });
    this.suelo = new Mesh(new PlaneGeometry(9000, 9000, 1, 1), this.materialSuelo);
    this.suelo.rotation.x = -Math.PI / 2;
    this.suelo.receiveShadow = true;
    this.escena.add(this.suelo);

    // Gnomon: 2 m de palo a 5 m al norte; su sombra es la prueba de la luz real.
    this.gnomon = new Mesh(new BoxGeometry(0.07, 2, 0.07), new MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.9 }));
    this.gnomon.position.set(0, 1, -5);
    this.gnomon.castShadow = true;
    this.gnomon.receiveShadow = true;
    this.escena.add(this.gnomon);

    this.cielo = new Mesh(
      new SphereGeometry(12000, 32, 16),
      new ShaderMaterial({
        uniforms: {
          colorCenit: { value: new Color("#1b4c8f") },
          colorHorizonte: { value: new Color("#a8c4e0") },
          solDir: { value: new Vector3(0, 1, 0) },
          solColor: { value: new Color("#ffd9a0") },
        },
        vertexShader: CIELO_VERTEX,
        fragmentShader: CIELO_FRAGMENT,
        side: BackSide,
        depthWrite: false,
      }),
    );
    this.cielo.frustumCulled = false;
    this.escena.add(this.cielo, this.solDisco, this.lunaDisco);

    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
  }

  private alturaOjo(): number {
    return clamp(this.estado.WalkAltitude, 1.7, 500);
  }

  actualizar(): void {
    const e = this.estado;
    const base = baseTangente(e.WorldShape, e.ObserverLat, e.ObserverLong);
    const solAng = e.derived.SunAnglesGlobe as { azimuth: number; elevation: number };
    const lunaAng = e.derived.MoonAnglesGlobe as { azimuth: number; elevation: number };
    const haciaSol = direccionLocal(solAng.azimuth, solAng.elevation, base);
    const haciaLuna = direccionLocal(lunaAng.azimuth, lunaAng.elevation, base);

    const solArriba = clamp(haciaSol.y, 0, 1);
    const iluminada = moonLitFraction(
      [haciaLuna.x, -haciaLuna.z, haciaLuna.y],
      [haciaSol.x, -haciaSol.z, haciaSol.y],
    );

    this.sol.visible = e.ShowSun;
    this.sol.position.copy(haciaSol.clone().multiplyScalar(250));
    this.sol.intensity = e.ShowSun ? 0.5 + solArriba * 3.2 : 0;
    this.sol.color.setRGB(1, 0.95 - solArriba * 0.05, 0.86 - solArriba * 0.1);

    this.luna.visible = e.ShowSun && e.ShowMoon;
    this.luna.position.copy(haciaLuna.clone().multiplyScalar(250));
    this.luna.intensity = e.ShowSun && e.ShowMoon ? 0.02 + iluminada * (1 - solArriba) * 0.5 : 0;

    this.hemisferio.intensity = 0.3 + solArriba * 0.45;
    this.ambiental.intensity = 0.1 + (1 - solArriba) * 0.15 * iluminada;

    // Agua o tierra bajo el observador, del mapa equirectangular.
    const agua = esAguaEn(e.ObserverLat, e.ObserverLong);
    this.materialSuelo.color.set(agua ? "#4a7fae" : "#ffffff");
    this.materialSuelo.roughness = agua ? 0.25 : 0.96;

    const cielo = this.cielo.material as ShaderMaterial;
    cielo.uniforms.solDir!.value = haciaSol;
    cielo.uniforms.colorHorizonte!.value = new Color().lerpColors(
      new Color("#131c30"),
      new Color("#cfe0f2"),
      0.12 + solArriba * 0.88,
    );
    cielo.uniforms.colorCenit!.value = new Color().lerpColors(new Color("#040814"), new Color("#2a63a8"), 0.08 + solArriba * 0.92);
    cielo.uniforms.solColor!.value = new Color("#ffcf8f");

    // La niebla del suelo sigue el color del horizonte del cielo.
    const niebla = this.escena.fog;
    if (niebla instanceof Fog) niebla.color.copy(cielo.uniforms.colorHorizonte!.value as Color);

    this.solDisco.visible = e.ShowSun && solAng.elevation > -2;
    this.solDisco.position.copy(haciaSol.clone().multiplyScalar(9000));
    this.lunaDisco.visible = e.ShowMoon && lunaAng.elevation > -2;
    this.lunaDisco.position.copy(haciaLuna.clone().multiplyScalar(9000));

    this.camara.position.set(0, this.alturaOjo(), 0);
    const h = (e.WalkHeading * Math.PI) / 180;
    const p = (e.WalkPitch * Math.PI) / 180;
    // Rumbo 0 = norte (−z), 90 = este (+x).
    const objetivo = new Vector3(Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p));
    this.camara.up.set(0, 1, 0);
    this.camara.lookAt(this.camara.position.clone().add(objetivo));
  }

  redimensionar(ancho: number, alto: number): void {
    this.camara.aspect = ancho / alto;
    this.camara.updateProjectionMatrix();
  }

  /** Suelta las geometrías y materiales al salir del modo. */
  dispose(): void {
    this.escena.traverse((objeto) => {
      const conGeometria = objeto as unknown as { geometry?: { dispose: () => void }; material?: { dispose: () => void } };
      conGeometria.geometry?.dispose();
      conGeometria.material?.dispose();
    });
    this.escena.clear();
  }

  static radioTierra(): number {
    return RADIO_TIERRA_M;
  }
}
