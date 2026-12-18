/**
 * paseo.ts — primera persona (modo Explorar).
 *
 * Escena aparte, en metros y centrada en el observador: en la escena orbital
 * 1 unidad son 1000 km y aquí 1 unidad es 1 m, así que no pueden compartir
 * cámara ni plano lejano.
 *
 * El suelo es un plano grande con una textura procedural que **se desplaza con
 * el caminante** (offset de la textura), y hay piedras/matas ancladas al mundo
 * en una rejilla que rodea a la cámara: así andar se ve, que es lo que fallaba
 * cuando la cámara se quedaba quieta sobre un plano infinito e idéntico.
 *
 * El Sol es una luz direccional de verdad (`DirectionalLight`) con sombras
 * suaves PCF: el gnomon proyecta su sombra y el suelo recibe la penumbra.
 */

import type {
  BufferAttribute} from "three";
import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  CapsuleGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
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
import { datosHorizonte, refraccionAparente } from "../core/physics";
import { EYE_HEIGHT_M } from "../core/caminante";
import { RADIUS_FE, moonLitFraction } from "../core/astro";
import type { Estado } from "../sim/estado";
import { crearLuminaria, esAguaEn } from "./cielo";
import { dibujarHorizonte } from "./horizonte";

const M_POR_GRADO = 111_320;
/** Lado del azulejo de suelo, en metros: el offset de la textura es distancia / lado. */
const AZULEJO_M = 18;
/** Lado de la celda de props, en metros. */
const CELDA_M = 26;
/** Radio de celdas de props alrededor de la cámara. */
const RADIO_CELDAS = 7;
/** Distancia y altura de la cámara en tercera persona, en metros. */
const CAMARA_DISTANCIA = 8;
const CAMARA_ALTURA = 2.5;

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
  color += solColor * pow(haciaSol, 16.0) * 0.6;
  color += solColor * pow(haciaSol, 3.0) * 0.09;
  gl_FragColor = vec4(color, 1.0);
}
`;

/**
 * Altura del terreno en metros para un punto del mundo (x = este, z = sur).
 * Suma de ondas: colinas de ~400 m de longitud y 30 m de alto, con detalle.
 * La usan el suelo, los props y la altura de la cámara, así no se desincronizan.
 */
export function alturaTerreno(x: number, z: number): number {
  return (
    26 * Math.sin(x / 380 + 1.3) * Math.cos(z / 520 - 0.4) +
    11 * Math.sin((x + z) / 170 + 2.1) +
    5 * Math.cos((x - 2 * z) / 90) +
    1.5 * Math.sin(x / 23) * Math.cos(z / 29)
  );
}

/** Hash determinista [0,1) para colocar props iguales en cada carga. */
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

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
  private readonly textura: CanvasTexture;
  private readonly gnomon: Mesh;
  private readonly avatar: Mesh;
  private readonly cielo: Mesh;
  private readonly solDisco: Points = crearLuminaria("sun", 16);
  private readonly lunaDisco: Points = crearLuminaria("moon", 12);
  private readonly props: InstancedMesh;
  private readonly matriz = new Matrix4();

  /** Tercera persona (muñeco) o primera; se alterna con la V. */
  private terceraPersona = true;
  /** Metros andados desde que se entró: x = este, z = sur. */
  private desplazamiento = { x: 0, z: 0 };
  private ultimoLat: number | null = null;
  private ultimoLng: number | null = null;
  private celdaX = Number.NaN;
  private celdaZ = Number.NaN;
  private celdaTerreno = Number.NaN;

  /** Silueta del relieve por acimut (tan del ángulo de elevación máximo). */
  private skyline = new Float32Array(0);
  private skylineClave = "";

  constructor(
    private readonly estado: Estado,
    private readonly renderer: WebGLRenderer,
  ) {
    this.escena.background = new Color("#0a1020");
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

    // Suelo: la textura se repite y su offset avanza con el caminante, así que
    // andar se ve aunque la cámara se quede en el origen.
    this.textura = texturaSuelo();
    this.textura.repeat.set(9000 / AZULEJO_M, 9000 / AZULEJO_M);
    this.materialSuelo = new MeshStandardMaterial({ map: this.textura, roughness: 0.96, metalness: 0 });
    this.suelo = new Mesh(new PlaneGeometry(9000, 9000, 120, 120), this.materialSuelo);
    this.suelo.rotation.x = -Math.PI / 2;
    this.suelo.receiveShadow = true;
    this.escena.add(this.suelo);
    this.desplazarTerreno();

    // Props anclados al mundo: piedras y matas en una rejilla que se recoloca
    // alrededor de la cámara (el equivalente a los edificios de un mapa).
    const lado = RADIO_CELDAS * 2 + 1;
    const geometria = new IcosahedronGeometry(0.9, 0);
    const material = new MeshStandardMaterial({ color: 0x6f7a5a, roughness: 1 });
    this.props = new InstancedMesh(geometria, material, lado * lado);
    this.props.castShadow = true;
    this.props.receiveShadow = true;
    this.props.frustumCulled = false;
    this.escena.add(this.props);

    // Personaje: una figura sencilla que camina por la superficie (tercera
    // persona, como el muñeco de un mapa). La cámara va detrás.
    this.avatar = new Mesh(
      new CapsuleGeometry(0.34, 1.05, 4, 10),
      new MeshStandardMaterial({ color: 0xf0f3f8, roughness: 0.6 }),
    );
    this.avatar.position.set(0, 0.95, 0);
    this.avatar.castShadow = true;
    this.escena.add(this.avatar);
    // Cabeza y manos, para que se lea como una figura y no como un pilar.
    const cabeza = new Mesh(new SphereGeometry(0.23, 16, 12), new MeshStandardMaterial({ color: 0xf3d9c4, roughness: 0.7 }));
    cabeza.position.set(0, 1.02, 0);
    cabeza.castShadow = true;
    this.avatar.add(cabeza);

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

  /** Acumula los metros andados desde el último estado y recoloca el mundo. */
  private avanzarMundo(): void {
    const e = this.estado;
    if (this.ultimoLat === null || this.ultimoLng === null) {
      this.ultimoLat = e.ObserverLat;
      this.ultimoLng = e.ObserverLong;
      return;
    }
    const dLat = e.ObserverLat - this.ultimoLat;
    const dLng = e.ObserverLong - this.ultimoLng;
    if (dLat === 0 && dLng === 0) return;
    this.ultimoLat = e.ObserverLat;
    this.ultimoLng = e.ObserverLong;

    const norte = dLat * M_POR_GRADO;
    const este = dLng * M_POR_GRADO * Math.cos((e.ObserverLat * Math.PI) / 180);
    this.desplazamiento.x += este;
    this.desplazamiento.z -= norte;

    // El suelo se queda quieto y la textura se desplaza: es lo que se ve al andar.
    this.textura.offset.set(this.desplazamiento.x / AZULEJO_M, this.desplazamiento.z / AZULEJO_M);
    this.desplazarTerreno();
    this.recolocarProps();
  }

  /** Aplica el relieve al plano: los vértices suben y bajan con el mundo. */
  private desplazarTerreno(): void {
    const celda = Math.floor(this.desplazamiento.x / 40) * 10000 + Math.floor(this.desplazamiento.z / 40);
    if (celda === this.celdaTerreno) return;
    this.celdaTerreno = celda;
    const posiciones = this.suelo.geometry.getAttribute("position") as BufferAttribute;
    const malla = this.suelo;
    malla.updateMatrixWorld();
    for (let i = 0; i < posiciones.count; i += 1) {
      // Coordenadas locales del plano (x, y) antes de girarlo; el giro lo lleva a (x, z).
      const x = posiciones.getX(i);
      const y = posiciones.getY(i);
      // Tras rotar -90° en X: mundo x = x, mundo z = -y.
      const altura = alturaTerreno(x + this.desplazamiento.x, -y + this.desplazamiento.z);
      posiciones.setZ(i, altura);
    }
    posiciones.needsUpdate = true;
    malla.geometry.computeVertexNormals();
    malla.geometry.computeBoundingSphere();
  }

  /** Coloca los props en una rejilla anclada al mundo alrededor de la cámara. */
  private recolocarProps(): void {
    const celdaX = Math.floor(this.desplazamiento.x / CELDA_M);
    const celdaZ = Math.floor(this.desplazamiento.z / CELDA_M);
    if (celdaX === this.celdaX && celdaZ === this.celdaZ) return;
    this.celdaX = celdaX;
    this.celdaZ = celdaZ;

    let i = 0;
    for (let dz = -RADIO_CELDAS; dz <= RADIO_CELDAS; dz += 1) {
      for (let dx = -RADIO_CELDAS; dx <= RADIO_CELDAS; dx += 1) {
        const cx = celdaX + dx;
        const cz = celdaZ + dz;
        const r1 = hash2(cx, cz);
        const r2 = hash2(cx + 11, cz + 7);
        const r3 = hash2(cx + 3, cz + 19);
        // Sin props en la celda central: el gnomon y el caminante mandan.
        if (dx === 0 && dz === 0) {
          this.matriz.makeScale(0, 0, 0);
          this.matriz.setPosition(0, -100, 0);
          this.props.setMatrixAt(i, this.matriz);
          i += 1;
          continue;
        }
        const x = (cx + 0.15 + r1 * 0.7) * CELDA_M - this.desplazamiento.x;
        const z = (cz + 0.15 + r2 * 0.7) * CELDA_M - this.desplazamiento.z;
        const escala = 0.4 + r3 * 0.9;
        this.matriz.makeRotationY(r1 * Math.PI * 2);
        this.matriz.scale(new Vector3(escala, escala * (0.6 + r2 * 0.8), escala));
        this.matriz.setPosition(x, alturaTerreno(cx * CELDA_M, cz * CELDA_M) + 0.1, z);
        this.props.setMatrixAt(i, this.matriz);
        i += 1;
      }
    }
    this.props.instanceMatrix.needsUpdate = true;
  }

  actualizar(): void {
    const e = this.estado;
    this.avanzarMundo();

    const base = baseTangente(e.WorldShape, e.ObserverLat, e.ObserverLong);
    const solAng = e.derived.SunAnglesGlobe as { azimuth: number; elevation: number };
    const lunaAng = e.derived.MoonAnglesGlobe as { azimuth: number; elevation: number };
    const alturaAqui = alturaTerreno(this.desplazamiento.x, this.desplazamiento.z);
    // La atmósfera eleva lo que está cerca del horizonte (refracción): el Sol se
    // pone más tarde y la Luna se ve antes de salir.
    const haciaSol = direccionLocal(solAng.azimuth, solAng.elevation + refraccionAparente(solAng.elevation), base);
    const haciaLuna = direccionLocal(lunaAng.azimuth, lunaAng.elevation + refraccionAparente(lunaAng.elevation), base);

    const solArriba = clamp(haciaSol.y, 0, 1);
    const iluminada = moonLitFraction(
      [haciaLuna.x, -haciaLuna.z, haciaLuna.y],
      [haciaSol.x, -haciaSol.z, haciaSol.y],
    );

    this.sol.visible = e.ShowSun;
    this.sol.position.copy(haciaSol.clone().multiplyScalar(250)).setY(alturaAqui + haciaSol.y * 250);
    this.sol.target.position.set(0, alturaAqui, 0);
    this.sol.intensity = e.ShowSun ? 0.5 + solArriba * 3.2 : 0;
    this.sol.color.setRGB(1, 0.95 - solArriba * 0.05, 0.86 - solArriba * 0.1);

    this.luna.visible = e.ShowSun && e.ShowMoon;
    this.luna.position.copy(haciaLuna.clone().multiplyScalar(250)).setY(alturaAqui + haciaLuna.y * 250);
    this.luna.target.position.set(0, alturaAqui, 0);
    this.luna.intensity = e.ShowSun && e.ShowMoon ? 0.02 + iluminada * (1 - solArriba) * 0.5 : 0;

    this.hemisferio.intensity = 0.3 + solArriba * 0.45;
    this.ambiental.intensity = 0.1 + (1 - solArriba) * 0.15 * iluminada;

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

    const niebla = this.escena.fog;
    if (niebla instanceof Fog) niebla.color.copy(cielo.uniforms.colorHorizonte!.value as Color);

    this.solDisco.visible = e.ShowSun && solAng.elevation > -2;
    this.solDisco.position.copy(haciaSol.clone().multiplyScalar(9000));
    this.lunaDisco.visible = e.ShowMoon && lunaAng.elevation > -2;
    this.lunaDisco.position.copy(haciaLuna.clone().multiplyScalar(9000));

    const h = (e.WalkHeading * Math.PI) / 180;
    const p = (e.WalkPitch * Math.PI) / 180;
    // Subir/bajar (E/Q o la barra táctil) eleva al caminante y la cámara.
    const vuelo = e.WalkAltitude - EYE_HEIGHT_M;
    if (this.terceraPersona) {
      // Cámara detrás del personaje: rumbo 0 = norte (−z), 90 = este (+x).
      const distancia = CAMARA_DISTANCIA * Math.cos(p);
      this.camara.position.set(
        Math.sin(h + Math.PI) * distancia,
        alturaTerreno(this.desplazamiento.x, this.desplazamiento.z) + vuelo + CAMARA_ALTURA + CAMARA_DISTANCIA * Math.sin(p),
        -Math.cos(h + Math.PI) * distancia,
      );
      this.camara.up.set(0, 1, 0);
      this.camara.lookAt(0, alturaTerreno(this.desplazamiento.x, this.desplazamiento.z) + vuelo + 1.9, 0);
      this.avatar.position.y = alturaAqui + vuelo + 0.95;
      this.avatar.rotation.y = -h;
      this.avatar.visible = true;
    } else {
      this.camara.position.set(0, alturaTerreno(this.desplazamiento.x, this.desplazamiento.z) + this.alturaOjo(), 0);
      const objetivo = new Vector3(Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p));
      this.camara.up.set(0, 1, 0);
      this.camara.lookAt(this.camara.position.clone().add(objetivo));
      this.avatar.visible = false;
    }

    // El gnomon está clavado en el mundo: al andar hay que dejarlo atrás.
    this.gnomon.position.set(
      1.6 - this.desplazamiento.x,
      alturaTerreno(this.desplazamiento.x - 1.6, this.desplazamiento.z + 5) + 1,
      -5 - this.desplazamiento.z,
    );
    this.gnomon.visible = true;

    // Los props se colocan también sin haberse movido todavía.
    if (Number.isNaN(this.celdaX)) this.recolocarProps();
  }

  /**
   * Silueta del relieve alrededor de la cámara: para cada acimut (2°), el
   * máximo tan(elevación) de la línea del terreno vista desde el ojo. Sirve
   * para no pintar el horizonte sobre una loma, como `Terrain.skyline` en Godot.
   */
  private obtenerSkyline(camX: number, camZ: number, camY: number): Float32Array {
    const clave = `${Math.round(camX / 2)}|${Math.round(camZ / 2)}|${Math.round(camY * 2)}`;
    if (clave === this.skylineClave) return this.skyline;
    this.skylineClave = clave;
    const bins = 180;
    const salida = new Float32Array(bins);
    const distancias: number[] = [];
    for (let d = 12; d <= 3500; d *= 1.06) distancias.push(d);
    for (let b = 0; b < bins; b += 1) {
      const az = ((b * 360) / bins) * (Math.PI / 180);
      const dx = Math.sin(az);
      const dz = -Math.cos(az);
      let maxTan = -Infinity;
      for (const d of distancias) {
        const alto = alturaTerreno(camX + dx * d, camZ + dz * d);
        const tan = (alto - camY) / d;
        if (tan > maxTan) maxTan = tan;
      }
      salida[b] = maxTan;
    }
    this.skyline = salida;
    return salida;
  }

  /** Horizonte geométrico y refractado sobre la vista a pie. */
  dibujarHorizonte(canvas: HTMLCanvasElement, ancho: number, alto: number, ratio: number): void {
    if (ancho <= 0 || alto <= 0) return;
    const anchoPx = Math.max(1, Math.round(ancho * ratio));
    const altoPx = Math.max(1, Math.round(alto * ratio));
    if (canvas.width !== anchoPx) canvas.width = anchoPx;
    if (canvas.height !== altoPx) canvas.height = altoPx;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const e = this.estado;
    const dir = new Vector3();
    this.camara.getWorldDirection(dir);
    const pitch = Math.asin(clamp(dir.y, -1, 1));
    const heading = (((Math.atan2(dir.x, -dir.z) * 180) / Math.PI) % 360 + 360) % 360;
    const camX = this.desplazamiento.x + this.camara.position.x;
    const camZ = this.desplazamiento.z + this.camara.position.z;
    // Altura sobre el nivel del mar, la misma que lee el HUD.
    const alturaOjo = this.alturaOjo();
    const skyline = this.obtenerSkyline(camX, camZ, this.camara.position.y);
    const bins = skyline.length || 1;
    const datos = datosHorizonte(e.Pressure, e.Temperature, alturaOjo);
    dibujarHorizonte(ctx, ancho, alto, {
      fovDeg: this.camara.fov,
      pitchRad: pitch,
      headingDeg: heading,
      dipGeometrico: (datos.geometric * Math.PI) / 180,
      dipRefractado: (datos.refracted * Math.PI) / 180,
      bloqueado: (azimutDeg, dipRad) => {
        const idx = ((Math.round((azimutDeg / 360) * bins) % bins) + bins) % bins;
        return (skyline[idx] ?? -Infinity) > -Math.tan(dipRad);
      },
    });
  }

  /** Telescopio: estrecha o ensancha el campo de la cámara a pie (8°-70°). */
  zoomTelescopio(factor: number): void {
    const fov = Math.min(Math.max(this.camara.fov / factor, 8), 70);
    this.camara.fov = fov;
    this.camara.updateProjectionMatrix();
    // Con el campo estrecho se pasa a primera persona: si no, el muñeco ocupa
    // el telescopio. Al volver a 30° o más, vuelve la tercera persona.
    this.terceraPersona = fov > 30;
    this.actualizar();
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
}
