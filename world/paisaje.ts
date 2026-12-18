/**
 * paisaje.ts — el mundo a pie, el mismo en tercera persona y con prismáticos:
 * mar o tierra curvados con el radio efectivo R', objetivos, Sol y Luna.
 *
 * Metros, centrada en el pie del observador. No hay una esfera de 6371 km en
 * float32: cada vértice se calcula en float64 como su caída bajo el plano
 * tangente (`puntoSuperficie`), así la precisión es la de la distancia local.
 * El horizonte que se ve sale de la geometría y de la profundidad, sin pintarlo.
 *
 * El personaje y el gnomon van en una segunda pasada (`primerPlano`), con su
 * propio plano cercano: así no estropean la profundidad de los kilómetros y
 * quedan siempre por delante del mundo y de las líneas del horizonte.
 *
 * Cerca hay relieve (`core/relieve.ts`), anclado al mundo para que andar se
 * note, y piedras en tierra. Se apaga antes del horizonte y nunca lo tapa.
 */

import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from "three";
import {
  coeficienteRefraccion,
  datosVista,
  fovVertical,
  puntoSuperficie,
  type DatosVista,
} from "../core/vista-horizonte";
import {
  ALCANCE_MAX_M,
  AMPLITUD_MAX_M,
  amplitudRelieve,
  ESCALAS,
  formaRelieve,
  LLANO_M,
} from "../core/relieve";
import { EYE_HEIGHT_M } from "../core/caminante";
import { refraccionAparente } from "../core/physics";
import type { Estado } from "../sim/estado";
import { crearLuminaria, esAguaEn } from "./cielo";
import { dibujarHorizonte } from "./horizonte";

const ANILLOS = 220;
const SECTORES = 360;
/** Acimut de cada objetivo (grados): separados para que no se tapen. */
export const ACIMUT_OBJETIVO = [0, 3] as const;
/** A partir de esta altura el objetivo se dibuja como montaña, no como mira. */
const ALTURA_MONTANA = 150;
const M_POR_GRADO = 111_320;
/** Lado de la celda de piedras (m) y celdas a cada lado del observador. */
const CELDA_M = 11;
const RADIO_CELDAS = 14;
/** Andado mínimo (m) para volver a calcular el relieve. */
const PASO_RELIEVE_M = 0.05;
/** Distancia y altura de la cámara en tercera persona, en metros. */
const CAMARA_DISTANCIA = 8;
const CAMARA_ALTURA = 2.5;
/** Personaje: radio y centro del cuerpo y de la cabeza sobre sus pies. */
const CUERPO = { radio: 0.34, bajo: 0.43, alto: 1.47 } as const;
const CABEZA = { radio: 0.23, centro: 1.97 } as const;

const CIELO_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CIELO_FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform vec3 cenit;
uniform vec3 horizonte;
void main() {
  float h = clamp(normalize(vDir).y, 0.0, 1.0);
  gl_FragColor = vec4(mix(horizonte, cenit, pow(h, 0.45)), 1.0);
  #include <colorspace_fragment>
}
`;

/** Número como literal float de GLSL. */
const glsl = (x: number) => x.toFixed(6);

/**
 * El relieve se calcula aquí para no recorrer la malla en la CPU en cada paso.
 * Es la misma fórmula que `core/relieve.ts` (la que prueban los tests y coloca
 * las piedras), con sus constantes.
 */
const MAR_VERTEX = /* glsl */ `
attribute float distancia;
uniform vec2 andado;
uniform float altura;
uniform float alcance;
uniform float radio;
uniform float escala;
varying float vDistancia;
varying float vSombra;
varying vec2 vMundo;
void main() {
  float d = distancia;
  vMundo = andado + position.xz;
  vDistancia = d;
  float hasta = min(0.6 * alcance, ${glsl(ALCANCE_MAX_M)});
  float amplitud = 0.0;
  if (d > 0.0 && d < hasta) {
    float visual = (alcance - d) * (alcance - d) / (2.0 * radio);
    amplitud = min(${glsl(AMPLITUD_MAX_M)}, min(0.5 * altura, 0.5 * visual))
      * smoothstep(0.0, ${glsl(LLANO_M)}, d) * (1.0 - smoothstep(0.35 * hasta, hasta, d)) * escala;
  }
  float alto = 0.0;
  vec2 pendiente = vec2(0.0);
  if (amplitud > 0.0) {
    vec2 p = andado + position.xz;
${ESCALAS.map(
  ({ onda, peso, giro }) => `    {
      float ve = ${glsl(peso)} * (1.0 - smoothstep(${glsl(12 * onda)}, ${glsl(30 * onda)}, d));
      float c = ${glsl(Math.cos(giro))};
      float s = ${glsl(Math.sin(giro))};
      float k = ${glsl((2 * Math.PI) / onda)};
      float u = (p.x * c - p.y * s) * k;
      float v = (p.x * s + p.y * c) * k * 0.83;
      alto += ve * sin(u) * cos(v);
      float du = ve * cos(u) * cos(v) * k;
      float dv = -ve * sin(u) * sin(v) * k * 0.83;
      pendiente += vec2(du * c + dv * s, -du * s + dv * c);
    }`,
).join("\n")}
  }
  // Luz fija desde el suroeste: laderas claras y oscuras, y cimas claras.
  float ladera = clamp((pendiente.x - pendiente.y) * 6.0, -0.45, 0.45);
  vSombra = (ladera + 0.25 * alto) * min(1.0, amplitud);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, position.y + amplitud * alto, position.z, 1.0);
}
`;

/** Azul oscuro con algo de bruma a lo lejos: el borde tiene que seguir leyéndose. */
const MAR_FRAGMENT = /* glsl */ `
varying float vDistancia;
varying float vSombra;
uniform vec3 cerca;
uniform vec3 lejos;
uniform float alcance;
uniform float grano;
varying vec2 vMundo;

/** Azar por celda; el módulo va sobre cada esquina para que no haya costuras. */
float azar(vec2 celda) {
  return fract(sin(dot(mod(celda, 289.0), vec2(1.0, 57.0))) * 43758.5453);
}

float ruido(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(azar(i), azar(i + vec2(1.0, 0.0)), f.x), mix(azar(i + vec2(0.0, 1.0)), azar(i + 1.0), f.x), f.y);
}

void main() {
  // Manchas y motas ancladas al mundo: sin ellas, andar sobre llano no se ve.
  float motas = (ruido(vMundo * 1.7) - 0.5) * (1.0 - smoothstep(10.0, 60.0, vDistancia));
  float manchas = (ruido(vMundo * 0.11) - 0.5) * (1.0 - smoothstep(80.0, 600.0, vDistancia));
  float textura = 1.0 + grano * (motas + manchas);
  float t = clamp(vDistancia / alcance, 0.0, 1.0);
  // La bruma se come el contraste del relieve antes que el color.
  float contraste = 1.0 - smoothstep(0.0, 0.25, t);
  gl_FragColor = vec4(mix(cerca * textura * (1.0 + vSombra * contraste), lejos, t * t * 0.8), 1.0);
  #include <colorspace_fragment>
}
`;

export class Paisaje {
  readonly escena = new Scene();
  readonly camara = new PerspectiveCamera(50, 1, 1, 100_000);
  /** Lo que está a unos metros: personaje, gnomon y su sombra. */
  private readonly primerPlano = new Scene();
  private readonly camaraCerca = new PerspectiveCamera(50, 1, 0.1, 600);
  private readonly avatar = crearAvatar();
  private readonly gnomon = new Mesh(new BoxGeometry(0.07, 2, 0.07), new MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.9 }));
  private readonly sombra = new Mesh(new CircleGeometry(LLANO_M, 48), new ShadowMaterial({ opacity: 0.45 }));
  private readonly solCerca = new DirectionalLight(0xfff4e0, 1);
  private readonly ambientalCerca = new AmbientLight(0x8899bb, 0.9);
  private readonly cielo: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly mar: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly objetivos = [new Group(), new Group()] as const;
  private readonly sol = crearLuminaria("sun", 16);
  private readonly luna = crearLuminaria("moon", 12);
  private readonly luz = new DirectionalLight(0xfff4e0, 1.6);
  private readonly ambiental = new AmbientLight(0x8899bb, 1.1);
  private datos: DatosVista;
  private claveMar = "";
  private claveObjetivos = "";
  private lejania = 0;
  private readonly piedras = new InstancedMesh(
    new IcosahedronGeometry(1, 0),
    new MeshLambertMaterial({ color: 0x8a8670 }),
    (RADIO_CELDAS * 2 + 1) ** 2,
  );
  /** Metros andados en primera persona: x = este, z = sur. */
  private andado = { x: 0, z: 0 };
  private ultimo: { lat: number; lng: number };
  private claveRelieve = "";

  constructor(
    private readonly estado: Estado,
    renderer: WebGLRenderer,
  ) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    this.datos = this.calcular(estado.WalkAltitude);
    this.ultimo = { lat: estado.ObserverLat, lng: estado.ObserverLong };
    this.piedras.frustumCulled = false;
    this.cielo = new Mesh(
      new SphereGeometry(1, 48, 24),
      new ShaderMaterial({
        uniforms: { cenit: { value: new Color() }, horizonte: { value: new Color() } },
        vertexShader: CIELO_VERTEX,
        fragmentShader: CIELO_FRAGMENT,
        side: BackSide,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.cielo.renderOrder = -1;
    this.cielo.frustumCulled = false;

    this.mar = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        uniforms: {
          cerca: { value: new Color() },
          lejos: { value: new Color() },
          alcance: { value: 1 },
          altura: { value: 1.7 },
          grano: { value: 0 },
          radio: { value: 1 },
          escala: { value: 1 },
          andado: { value: new Vector2() },
        },
        vertexShader: MAR_VERTEX,
        fragmentShader: MAR_FRAGMENT,
      }),
    );
    this.mar.frustumCulled = false;

    this.luz.position.set(-0.5, 0.8, 0.6);
    this.escena.add(this.cielo, this.mar, this.luz, this.ambiental, ...this.objetivos, this.sol, this.luna, this.piedras);

    const sombras = this.solCerca.shadow;
    this.solCerca.castShadow = true;
    sombras.mapSize.set(2048, 2048);
    Object.assign(sombras.camera, { near: 0.5, far: 80, left: -14, right: 14, top: 14, bottom: -14 });
    sombras.bias = -0.0005;
    this.sombra.rotation.x = -Math.PI / 2;
    this.sombra.receiveShadow = true;
    this.gnomon.castShadow = true;
    this.primerPlano.add(this.solCerca, this.ambientalCerca, this.avatar, this.gnomon, this.sombra);
  }

  private calcular(altura: number): DatosVista {
    const e = this.estado;
    return datosVista(altura, coeficienteRefraccion(e.Refraction, e.Pressure, e.Temperature));
  }

  actualizar(): void {
    // Los datos son los del punto de vista: el ojo, o la cámara que sigue al
    // personaje, para que el horizonte dibujado y sus líneas coincidan.
    const punto = this.puntoDeVista();
    this.datos = this.calcular(punto.y);
    const sol = (this.estado.derived.SunAnglesGlobe as { elevation: number }).elevation;
    const dia = Math.min(Math.max((sol + 6) / 30, 0), 1);
    const cielo = this.cielo.material.uniforms;
    (cielo.cenit!.value as Color).lerpColors(new Color("#040814"), new Color("#2a63a8"), 0.08 + dia * 0.92);
    (cielo.horizonte!.value as Color).lerpColors(new Color("#1b2741"), new Color("#cfe0f2"), 0.12 + dia * 0.88);
    const mar = this.mar.material.uniforms;
    // Mar o tierra según el píxel del mapa bajo el personaje; las dos son lisas.
    const agua = esAguaEn(this.estado.ObserverLat, this.estado.ObserverLong);
    const [cerca, lejos] = agua ? ["#0f3a5c", "#4d7a9c"] : ["#3d5230", "#7d8f72"];
    (mar.cerca!.value as Color).lerpColors(new Color("#050b16"), new Color(cerca), 0.15 + dia * 0.85);
    (mar.lejos!.value as Color).lerpColors(new Color("#0c1426"), new Color(lejos), 0.15 + dia * 0.85);
    mar.alcance!.value = this.datos.distancia;
    mar.grano!.value = agua ? 0.12 : 0.3;

    this.construirMar();
    this.aplicarRelieve(agua);
    this.construirObjetivos();
    this.colocarCamara(punto);
    this.colocarAstros();
    this.colocarPrimerPlano(dia);
  }

  /** Altura de los pies del personaje: 0 en el suelo, la del vuelo si sube. */
  private alturaPies(): number {
    return Math.max(0, this.estado.WalkAltitude - EYE_HEIGHT_M);
  }

  /** Posición de la cámara: en los ojos, o detrás y por encima del personaje. */
  private puntoDeVista(): Vector3 {
    const e = this.estado;
    if (e.HorizonMode) return new Vector3(0, e.WalkAltitude, 0);
    const h = (e.WalkHeading * Math.PI) / 180;
    const p = (e.WalkPitch * Math.PI) / 180;
    const atras = CAMARA_DISTANCIA * Math.cos(p);
    const alto = this.alturaPies() + CAMARA_ALTURA + CAMARA_DISTANCIA * Math.sin(p);
    return new Vector3(-Math.sin(h) * atras, Math.max(alto, 0.3), Math.cos(h) * atras);
  }

  /** Sol y Luna en su azimut de brújula, levantados por la refracción. */
  private colocarAstros(): void {
    const e = this.estado;
    const lejos = (this.camara.near + this.camara.far) / 2;
    for (const [punto, angulos, visible] of [
      [this.sol, e.derived.SunAnglesGlobe, e.ShowSun],
      [this.luna, e.derived.MoonAnglesGlobe, e.ShowMoon],
    ] as const) {
      const { azimuth, elevation } = angulos as { azimuth: number; elevation: number };
      const az = (azimuth * Math.PI) / 180;
      const el = ((elevation + refraccionAparente(elevation)) * Math.PI) / 180;
      const ojo = this.camara.position;
      // Sin prueba de profundidad: bajo el horizonte se oculta aquí.
      punto.visible = visible && el > -this.datos.dipRefractado;
      punto.position.set(
        ojo.x + lejos * Math.cos(el) * Math.sin(az),
        ojo.y + lejos * Math.sin(el),
        ojo.z - lejos * Math.cos(el) * Math.cos(az),
      );
    }
  }

  /** Malla radial: densa cerca, espaciada a lo lejos y con un anillo en el horizonte. */
  private construirMar(): void {
    const { altura, radio, distancia } = this.datos;
    // Al subir, la malla solo se rehace cada 1 % de altura.
    const clave = `${Math.round(Math.log(altura) * 100)}|${radio.toFixed(0)}`;
    if (clave === this.claveMar) return;
    this.claveMar = clave;

    const primero = altura * 0.1;
    const ultimo = distancia * 1.6 + 2000;
    const razon = (ultimo / primero) ** (1 / (ANILLOS - 1));
    const distancias = [0, distancia];
    for (let i = 0; i < ANILLOS; i += 1) distancias.push(primero * razon ** i);
    distancias.sort((a, b) => a - b);

    const columnas = SECTORES + 1;
    const posiciones = new Float32Array(distancias.length * columnas * 3);
    const lejania = new Float32Array(distancias.length * columnas);
    const indices: number[] = [];
    distancias.forEach((d, i) => {
      const p = puntoSuperficie(d, radio);
      for (let j = 0; j < columnas; j += 1) {
        const a = (j / SECTORES) * Math.PI * 2;
        const v = i * columnas + j;
        posiciones.set([p.avance * Math.sin(a), -p.caida, -p.avance * Math.cos(a)], v * 3);
        lejania[v] = d;
        if (i > 0 && j > 0) {
          const antes = v - columnas;
          // Cara visible hacia arriba.
          indices.push(antes - 1, v, v - 1, antes - 1, antes, v);
        }
      }
    });
    this.mar.geometry.dispose();
    const geometria = new BufferGeometry();
    geometria.setAttribute("position", new BufferAttribute(posiciones, 3));
    geometria.setAttribute("distancia", new BufferAttribute(lejania, 1));
    geometria.setIndex(indices);
    this.mar.geometry = geometria;
    this.lejania = ultimo;
  }

  /** Cuenta lo andado y mueve con ello el relieve y las piedras. */
  private aplicarRelieve(agua: boolean): void {
    const e = this.estado;
    const norte = (e.ObserverLat - this.ultimo.lat) * M_POR_GRADO;
    const dLng = ((e.ObserverLong - this.ultimo.lng + 540) % 360) - 180;
    const este = dLng * M_POR_GRADO * Math.cos((e.ObserverLat * Math.PI) / 180);
    if (Math.hypot(este, norte) >= PASO_RELIEVE_M) {
      this.andado.x += este;
      this.andado.z -= norte;
      this.ultimo = { lat: e.ObserverLat, lng: e.ObserverLong };
    }
    const u = this.mar.material.uniforms;
    (u.andado!.value as Vector2).set(this.andado.x, this.andado.z);
    u.altura!.value = this.datos.altura;
    u.radio!.value = this.datos.radio;
    // En el mar, oleaje bajo.
    u.escala!.value = agua ? 0.2 : 1;

    const clave = `${this.andado.x.toFixed(2)}|${this.andado.z.toFixed(2)}|${agua}|${this.claveMar}`;
    if (clave === this.claveRelieve) return;
    this.claveRelieve = clave;
    this.colocarPiedras(agua);
  }

  /** Piedras ancladas al mundo, apoyadas en el relieve: dan escala y paralaje. */
  private colocarPiedras(agua: boolean): void {
    this.piedras.visible = !agua;
    if (agua) return;
    const { altura, distancia, radio } = this.datos;
    const matriz = new Matrix4();
    const celdaX = Math.floor(this.andado.x / CELDA_M);
    const celdaZ = Math.floor(this.andado.z / CELDA_M);
    let n = 0;
    for (let i = -RADIO_CELDAS; i <= RADIO_CELDAS; i += 1) {
      for (let j = -RADIO_CELDAS; j <= RADIO_CELDAS; j += 1) {
        const cx = celdaX + i;
        const cz = celdaZ + j;
        const azar = (k: number) => {
          const s = Math.sin(cx * 127.1 + cz * 311.7 + k * 74.7) * 43758.5453;
          return s - Math.floor(s);
        };
        const x = (cx + azar(1)) * CELDA_M - this.andado.x;
        const z = (cz + azar(2)) * CELDA_M - this.andado.z;
        const d = Math.hypot(x, z);
        const amplitud = amplitudRelieve(d, altura, distancia, radio);
        const lado = Math.min(0.15 + azar(3) * 0.5, amplitud * 0.6);
        if (lado <= 0.01) continue;
        const suelo = amplitud * formaRelieve(this.andado.x + x, this.andado.z + z, d).alto;
        matriz.makeRotationY(azar(4) * Math.PI * 2);
        matriz.scale(new Vector3(lado, lado * 0.7, lado));
        matriz.setPosition(x, -puntoSuperficie(d, radio).caida + suelo, z);
        this.piedras.setMatrixAt(n, matriz);
        n += 1;
      }
    }
    this.piedras.count = n;
    this.piedras.instanceMatrix.needsUpdate = true;
  }

  private listaObjetivos(): Array<{ distancia: number; alto: number }> {
    const e = this.estado;
    return [
      { distancia: e.TargetDistance, alto: e.TargetHeight },
      { distancia: e.Target2Distance, alto: e.Target2Height },
    ];
  }

  /** Cada objetivo se planta en la superficie curva, inclinado con la vertical local. */
  private construirObjetivos(): void {
    const { radio } = this.datos;
    const lista = this.listaObjetivos();
    const clave = `${radio.toFixed(0)}|${lista.map((o) => `${o.distancia}:${o.alto}`).join("|")}`;
    if (clave === this.claveObjetivos) return;
    this.claveObjetivos = clave;

    lista.forEach(({ distancia, alto }, i) => {
      const grupo = this.objetivos[i]!;
      vaciar(grupo);
      grupo.visible = distancia > 0;
      if (distancia <= 0) return;

      if (alto >= ALTURA_MONTANA) {
        const monte = new Mesh(new ConeGeometry(alto * 1.5, alto, 48), new MeshLambertMaterial({ color: 0x7a6a52 }));
        monte.position.y = alto / 2;
        grupo.add(monte);
      } else {
        // Mira de diez tramos rojos y blancos: cada uno es un décimo de la altura.
        const tramo = alto / 10;
        for (let t = 0; t < 10; t += 1) {
          const caja = new Mesh(
            new BoxGeometry(alto * 0.08, tramo, alto * 0.08),
            new MeshLambertMaterial({ color: t % 2 === 0 ? 0xd8432f : 0xf4f4f4 }),
          );
          caja.position.y = tramo * (t + 0.5);
          grupo.add(caja);
        }
      }

      const az = (ACIMUT_OBJETIVO[i]! * Math.PI) / 180;
      const p = puntoSuperficie(distancia, radio);
      grupo.position.set(p.avance * Math.sin(az), -p.caida, -p.avance * Math.cos(az));
      const inclinacion = Math.sin(p.angulo);
      const arriba = new Vector3(Math.sin(az) * inclinacion, Math.cos(p.angulo), -Math.cos(az) * inclinacion);
      grupo.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), arriba);
    });
  }

  private colocarCamara(punto: Vector3): void {
    const e = this.estado;
    const altura = punto.y;
    this.camara.position.copy(punto);
    this.camara.up.set(0, 1, 0);
    if (e.HorizonMode) {
      const h = (e.WalkHeading * Math.PI) / 180;
      const p = (e.WalkPitch * Math.PI) / 180;
      this.camara.lookAt(Math.sin(h) * Math.cos(p), altura + Math.sin(p), -Math.cos(h) * Math.cos(p));
      this.camara.fov = fovVertical(e.FocalMm, this.camara.aspect);
    } else {
      this.camara.lookAt(0, this.alturaPies() + 1.9, 0);
      this.camara.fov = e.WalkFov;
    }
    const fov = this.camara.fov;
    const cabeceo = this.cabeceo();

    // El plano cercano se aleja cuanto permite la vista: así la profundidad
    // distingue a 40 km qué tapa el mar.
    const media = Math.atan(Math.tan((fov * Math.PI) / 360) * Math.hypot(1, this.camara.aspect));
    const bajada = Math.min(Math.PI / 2, Math.max(0, -cabeceo) + media);
    // El relieve sube como mucho media altura del ojo.
    let cerca = (0.35 * altura * Math.max(Math.cos(media), 0.2)) / Math.sin(bajada);
    let lejos = this.lejania;
    for (const { distancia, alto } of this.listaObjetivos()) {
      if (distancia <= 0) continue;
      cerca = Math.min(cerca, distancia * 0.5);
      lejos = Math.max(lejos, distancia + alto * 2);
    }
    this.camara.near = Math.max(cerca, 0.2);
    this.camara.far = lejos * 1.2;
    this.camara.updateProjectionMatrix();
    this.camara.updateMatrixWorld();

    this.cielo.position.copy(this.camara.position);
    this.cielo.scale.setScalar((this.camara.near + this.camara.far) / 2);
  }

  /** Cabeceo real de la cámara, en radianes. */
  private cabeceo(): number {
    const dir = new Vector3(0, 0, -1).applyQuaternion(this.camara.quaternion);
    return Math.asin(Math.min(Math.max(dir.y, -1), 1));
  }

  /** Personaje, gnomon y luz cercana. */
  private colocarPrimerPlano(dia: number): void {
    const e = this.estado;
    const { azimuth, elevation } = e.derived.SunAnglesGlobe as { azimuth: number; elevation: number };
    const az = (azimuth * Math.PI) / 180;
    const el = ((elevation + refraccionAparente(elevation)) * Math.PI) / 180;
    const haciaSol = new Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
    const luzSol = e.ShowSun && el > 0 ? 0.4 + Math.sin(el) * 2.6 : 0;
    this.solCerca.position.copy(haciaSol).multiplyScalar(30);
    this.solCerca.intensity = luzSol;
    this.ambientalCerca.intensity = 0.35 + dia * 0.8;
    this.luz.position.copy(haciaSol);
    this.luz.intensity = luzSol * 0.6;
    this.ambiental.intensity = 0.4 + dia * 0.9;

    this.avatar.visible = !e.HorizonMode;
    this.avatar.position.set(0, this.alturaPies(), 0);
    this.avatar.rotation.y = (-e.WalkHeading * Math.PI) / 180;
    // El gnomon (2 m) está clavado en el mundo: al andar se queda atrás.
    this.gnomon.position.set(1.6 - this.andado.x, 1, -5 - this.andado.z);
    this.gnomon.visible = !e.HorizonMode;
    this.sombra.visible = !e.HorizonMode;

    this.camaraCerca.position.copy(this.camara.position);
    this.camaraCerca.quaternion.copy(this.camara.quaternion);
    this.camaraCerca.fov = this.camara.fov;
    this.camaraCerca.aspect = this.camara.aspect;
    this.camaraCerca.updateProjectionMatrix();
    this.camaraCerca.updateMatrixWorld();
  }

  renderizar(renderer: WebGLRenderer): void {
    renderer.render(this.escena, this.camara);
    if (this.estado.HorizonMode) return;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.primerPlano, this.camaraCerca);
    renderer.autoClear = true;
  }

  dibujarLineas(canvas: HTMLCanvasElement, ancho: number, alto: number, ratio: number): void {
    const anchoPx = Math.max(1, Math.round(ancho * ratio));
    const altoPx = Math.max(1, Math.round(alto * ratio));
    if (canvas.width !== anchoPx) canvas.width = anchoPx;
    if (canvas.height !== altoPx) canvas.height = altoPx;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    dibujarHorizonte(ctx, ancho, alto, {
      fovDeg: this.camara.fov,
      pitchRad: this.cabeceo(),
      headingDeg: this.estado.WalkHeading,
      dipGeometrico: this.datos.dipGeometrico,
      dipRefractado: this.datos.dipRefractado,
      // El nivel del ojo y su rótulo solo tienen sentido mirando por los ojos.
      ...(this.estado.HorizonMode ? { nivelOjo: "0°" } : {}),
    });
    if (!this.estado.HorizonMode) this.recortarPersonaje(ctx, ancho, alto);
  }

  /** Borra de las líneas la silueta del personaje, que va por delante de ellas. */
  private recortarPersonaje(ctx: CanvasRenderingContext2D, ancho: number, alto: number): void {
    const focal = alto / 2 / Math.tan((this.camara.fov * Math.PI) / 360);
    const proyectar = (y: number) => {
      const v = new Vector3(0, this.alturaPies() + y, 0).applyMatrix4(this.camara.matrixWorldInverse);
      const fondo = -v.z;
      v.applyMatrix4(this.camara.projectionMatrix);
      return { x: ((v.x + 1) / 2) * ancho, y: ((1 - v.y) / 2) * alto, escala: fondo > 0 ? focal / fondo : 0 };
    };
    const bajo = proyectar(CUERPO.bajo);
    const arriba = proyectar(CUERPO.alto);
    const cabeza = proyectar(CABEZA.centro);
    if (!bajo.escala || !arriba.escala) return;
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = ctx.fillStyle = "#000";
    ctx.lineCap = "round";
    ctx.lineWidth = 2 * CUERPO.radio * arriba.escala;
    ctx.beginPath();
    ctx.moveTo(bajo.x, bajo.y);
    ctx.lineTo(arriba.x, arriba.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cabeza.x, cabeza.y, CABEZA.radio * cabeza.escala, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  redimensionar(ancho: number, alto: number): void {
    this.camara.aspect = ancho / alto;
    this.actualizar();
  }

  dispose(): void {
    for (const grupo of this.objetivos) vaciar(grupo);
    this.primerPlano.traverse((objeto) => {
      const { geometry, material } = objeto as Partial<Mesh<BufferGeometry, MeshStandardMaterial>>;
      geometry?.dispose();
      material?.dispose();
    });
    this.primerPlano.clear();
    for (const punto of [this.sol, this.luna]) {
      punto.geometry.dispose();
      (punto.material as ShaderMaterial).dispose();
    }
    this.mar.geometry.dispose();
    this.mar.material.dispose();
    this.piedras.geometry.dispose();
    (this.piedras.material as MeshLambertMaterial).dispose();
    this.piedras.dispose();
    this.cielo.geometry.dispose();
    this.cielo.material.dispose();
    this.escena.clear();
  }
}

/** Figura sencilla: cápsula y cabeza, con los pies en el origen. */
function crearAvatar(): Group {
  const figura = new Group();
  const cuerpo = new Mesh(
    new CapsuleGeometry(CUERPO.radio, CUERPO.alto - CUERPO.bajo, 4, 10),
    new MeshStandardMaterial({ color: 0xf0f3f8, roughness: 0.6 }),
  );
  cuerpo.position.y = (CUERPO.alto + CUERPO.bajo) / 2;
  const cabeza = new Mesh(new SphereGeometry(CABEZA.radio, 16, 12), new MeshStandardMaterial({ color: 0xf3d9c4, roughness: 0.7 }));
  cabeza.position.y = CABEZA.centro;
  cuerpo.castShadow = cabeza.castShadow = true;
  figura.add(cuerpo, cabeza);
  return figura;
}

function vaciar(grupo: Group): void {
  for (const hijo of [...grupo.children]) {
    const malla = hijo as Mesh<BufferGeometry, MeshLambertMaterial>;
    malla.geometry.dispose();
    malla.material.dispose();
    grupo.remove(malla);
  }
}
