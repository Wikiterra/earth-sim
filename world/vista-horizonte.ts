/**
 * vista-horizonte.ts — escena del modo Horizonte: primera persona sobre un mar
 * curvado con el radio efectivo R', con uno o dos objetivos.
 *
 * Metros, centrada en el pie del observador. No hay una esfera de 6371 km en
 * float32: cada vértice se calcula en float64 como su caída bajo el plano
 * tangente (`puntoSuperficie`), así la precisión es la de la distancia local.
 * El horizonte que se ve sale de la geometría y de la profundidad, sin pintarlo.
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
  Color,
  ConeGeometry,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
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
void main() {
  float d = distancia;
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
void main() {
  float t = clamp(vDistancia / alcance, 0.0, 1.0);
  // La bruma se come el contraste del relieve antes que el color.
  float contraste = 1.0 - smoothstep(0.0, 0.25, t);
  gl_FragColor = vec4(mix(cerca * (1.0 + vSombra * contraste), lejos, t * t * 0.8), 1.0);
  #include <colorspace_fragment>
}
`;

export class VistaHorizonte {
  readonly escena = new Scene();
  readonly camara = new PerspectiveCamera(50, 1, 1, 100_000);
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

  constructor(private readonly estado: Estado) {
    this.datos = this.calcular();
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
  }

  private calcular(): DatosVista {
    const e = this.estado;
    return datosVista(e.WalkAltitude, coeficienteRefraccion(e.Refraction, e.Pressure, e.Temperature));
  }

  actualizar(): void {
    this.datos = this.calcular();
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

    this.construirMar();
    this.aplicarRelieve(agua);
    this.construirObjetivos();
    this.colocarCamara();
    this.colocarAstros();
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
      // Sin prueba de profundidad: bajo el horizonte se oculta aquí.
      punto.visible = visible && el > -this.datos.dipRefractado;
      punto.position.set(
        lejos * Math.cos(el) * Math.sin(az),
        this.datos.altura + lejos * Math.sin(el),
        -lejos * Math.cos(el) * Math.cos(az),
      );
    }
  }

  /** Malla radial: densa cerca, espaciada a lo lejos y con un anillo en el horizonte. */
  private construirMar(): void {
    const { altura, radio, distancia } = this.datos;
    const clave = `${altura.toFixed(2)}|${radio.toFixed(0)}`;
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

  private colocarCamara(): void {
    const e = this.estado;
    const { altura } = this.datos;
    const h = (e.WalkHeading * Math.PI) / 180;
    const p = (e.WalkPitch * Math.PI) / 180;
    const fov = fovVertical(e.FocalMm, this.camara.aspect);
    this.camara.fov = fov;

    // El plano cercano se aleja cuanto permite la vista: así la profundidad
    // distingue a 40 km qué tapa el mar.
    const media = Math.atan(Math.tan((fov * Math.PI) / 360) * Math.hypot(1, this.camara.aspect));
    const bajada = Math.min(Math.PI / 2, Math.max(0, -p) + media);
    // El relieve sube como mucho media altura del ojo.
    let cerca = (0.35 * altura * Math.cos(media)) / Math.sin(bajada);
    let lejos = this.lejania;
    for (const { distancia, alto } of this.listaObjetivos()) {
      if (distancia <= 0) continue;
      cerca = Math.min(cerca, distancia * 0.5);
      lejos = Math.max(lejos, distancia + alto * 2);
    }
    this.camara.near = Math.max(cerca, 0.2);
    this.camara.far = lejos * 1.2;

    this.camara.position.set(0, altura, 0);
    this.camara.up.set(0, 1, 0);
    this.camara.lookAt(Math.sin(h) * Math.cos(p), altura + Math.sin(p), -Math.cos(h) * Math.cos(p));
    this.camara.updateProjectionMatrix();

    this.cielo.position.copy(this.camara.position);
    this.cielo.scale.setScalar((this.camara.near + this.camara.far) / 2);
  }

  dibujarLineas(canvas: HTMLCanvasElement, ancho: number, alto: number, ratio: number, rotulo = ""): void {
    const anchoPx = Math.max(1, Math.round(ancho * ratio));
    const altoPx = Math.max(1, Math.round(alto * ratio));
    if (canvas.width !== anchoPx) canvas.width = anchoPx;
    if (canvas.height !== altoPx) canvas.height = altoPx;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    dibujarHorizonte(ctx, ancho, alto, {
      fovDeg: this.camara.fov,
      pitchRad: (this.estado.WalkPitch * Math.PI) / 180,
      headingDeg: this.estado.WalkHeading,
      dipGeometrico: this.datos.dipGeometrico,
      dipRefractado: this.datos.dipRefractado,
      nivelOjo: rotulo || "0°",
    });
  }

  redimensionar(ancho: number, alto: number): void {
    this.camara.aspect = ancho / alto;
    this.actualizar();
  }

  dispose(): void {
    for (const grupo of this.objetivos) vaciar(grupo);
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

function vaciar(grupo: Group): void {
  for (const hijo of [...grupo.children]) {
    const malla = hijo as Mesh<BufferGeometry, MeshLambertMaterial>;
    malla.geometry.dispose();
    malla.material.dispose();
    grupo.remove(malla);
  }
}
