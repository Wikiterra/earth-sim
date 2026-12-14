/**
 * cielo.ts — lo que rodea a la superficie: mapa, rejilla, domo, estrellas y los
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
import { latLngToScene, type Forma } from "../core/geometria-mundo";
import { aThree, UNIDADES_POR_KM } from "./espacio";

/** Lienzo del mapa ya rasterizado, para consultar mar o tierra (y el color). */
let lienzoMapa: HTMLCanvasElement | null = null;

/** Textura equirectangular a partir del SVG del mapa (sin PNG versionado). */
export async function cargarMapa(url = "earth_map.svg", ancho = 2048): Promise<Texture> {
  const imagen = new Image();
  imagen.src = url;
  await imagen.decode();

  const alto = Math.max(1, Math.round((ancho * imagen.naturalHeight) / imagen.naturalWidth));
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("sin contexto 2D para el mapa");
  ctx.drawImage(imagen, 0, 0, ancho, alto);
  lienzoMapa = lienzo;

  const textura = new CanvasTexture(lienzo);
  textura.colorSpace = SRGBColorSpace;
  textura.anisotropy = 4;
  // v = 0 es el norte en la malla y en el shader (lat = (0.5 - v)·π): la textura
  // tiene que entrar sin el volteo vertical por defecto de three, o el mapa sale
  // boca abajo (Antártida arriba).
  textura.flipY = false;
  return textura;
}

/** ¿Es agua el punto geográfico? (el océano del mapa es más azul que verde). */
export function esAguaEn(lat: number, lng: number): boolean {
  const lienzo = lienzoMapa;
  if (!lienzo) return false;
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const u = Math.min(Math.max((lng + 180) / 360, 0), 0.999999);
  const v = Math.min(Math.max((90 - lat) / 180, 0), 0.999999);
  const x = Math.floor(u * lienzo.width);
  const y = Math.floor(v * lienzo.height);
  const pixel = ctx.getImageData(x, y, 1, 1).data;
  return (pixel[2] ?? 0) > (pixel[1] ?? 0) + 8;
}

/** Rejilla de meridianos y paralelos cada `paso` grados. */
export function crearRejilla(forma: Forma, radio: number, paso = 15): LineSegments {
  const puntos: number[] = [];
  const punto = (la: number, lo: number) => aThree(latLngToScene(forma, radio, la, lo));

  for (let lo = -180; lo < 180; lo += paso) {
    for (let la = -90; la < 90; la += paso) {
      const a = punto(la, lo);
      const b = punto(la + paso, lo);
      puntos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (let la = -75; la <= 75; la += paso) {
    for (let lo = -180; lo < 180; lo += paso) {
      const a = punto(la, lo);
      const b = punto(la, lo + paso);
      puntos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  const geometria = new BufferGeometry();
  geometria.setAttribute("position", new Float32BufferAttribute(puntos, 3));
  const material = new LineBasicMaterial({ color: new Color("#3b6ea5"), transparent: true, opacity: 0.35 });
  return new LineSegments(geometria, material);
}

/**
 * Cúpula de alambre: meridianos cada 30° y anillos de altura. Se dibuja con
 * líneas y no con `WireframeGeometry` porque en el polo convergen cientos de
 * triángulos y se ve una mancha blanca.
 *
 * La geometría es unitaria (radio 1, altura 1) y se escala al colocarla; con
 * `escalaY` negativa sirve de cúpula inferior (el "infierno" del disco).
 */
export function crearDomo(color = "#7c93b8", opacidad = 0.18): LineSegments {
  const puntos: number[] = [];
  const punto = (lngGrados: number, elevacionGrados: number) => {
    const lng = (lngGrados * Math.PI) / 180;
    const ele = (elevacionGrados * Math.PI) / 180;
    return new Vector3(Math.cos(ele) * Math.cos(lng), Math.sin(ele), Math.cos(ele) * Math.sin(lng));
  };

  for (let lng = 0; lng < 360; lng += 30) {
    // Hasta 84° y no hasta el polo: cientos de meridianos convergiendo en un
    // punto, vistos desde arriba, se leen como una mancha blanca.
    for (let ele = 0; ele < 72; ele += 4) {
      const a = punto(lng, ele);
      const b = punto(lng, ele + 4);
      puntos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  for (let ele = 15; ele <= 75; ele += 15) {
    for (let lng = 0; lng < 360; lng += 10) {
      const a = punto(lng, ele);
      const b = punto(lng + 10, ele);
      puntos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }

  const geometria = new BufferGeometry();
  geometria.setAttribute("position", new Float32BufferAttribute(puntos, 3));
  const material = new LineBasicMaterial({ color: new Color(color), transparent: true, opacity: opacidad });
  return new LineSegments(geometria, material);
}

/**
 * Halo atmosférico: la penumbra que se ve de verdad en el terminador. El Sol
 * mide 0,53°, así que su sombra geométrica es casi dura; este halo, sumado a una
 * banda de terminador de unos grados, es lo que da el crepúsculo.
 */
export function crearAtmosfera(radioKm: number): Mesh {
  const geometria = new SphereGeometry(radioKm * UNIDADES_POR_KM * 1.012, 48, 32);
  const material = new ShaderMaterial({
    uniforms: {
      sunDir: { value: new Vector3(1, 0, 0) },
      colorDia: { value: new Color("#7fb4ff") },
      colorNoche: { value: new Color("#1b2b4a") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vVista;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 vista = modelViewMatrix * vec4(position, 1.0);
        vVista = normalize(-vista.xyz);
        gl_Position = projectionMatrix * vista;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDir;
      uniform vec3 colorDia;
      uniform vec3 colorNoche;
      varying vec3 vNormal;
      varying vec3 vVista;
      void main() {
        float borde = pow(1.0 - max(dot(vNormal, vVista), 0.0), 2.6);
        float luz = max(dot(normalize(vNormal), normalize(sunDir)), 0.0);
        vec3 color = mix(colorNoche, colorDia, smoothstep(0.0, 0.55, luz));
        gl_FragColor = vec4(color * borde, borde * 0.55);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: 1, // FrontSide: el halo
    blending: AdditiveBlending,
  });
  return new Mesh(geometria, material);
}

/**
 * Toro electromagnético que rodea el disco. Se anima en el bucle (giro y pulso).
 */
export function crearToro(radioKm: number, gruesoKm: number, color = "#59d7ff"): Mesh {
  const geometria = new TorusGeometry(radioKm * UNIDADES_POR_KM, Math.max(gruesoKm * UNIDADES_POR_KM, 0.02), 10, 128);
  const material = new MeshBasicMaterial({
    color: new Color(color),
    transparent: true,
    opacity: 0.75,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const toro = new Mesh(geometria, material);
  toro.rotation.x = Math.PI / 2;
  toro.renderOrder = 5;
  return toro;
}

/** Halo atmosférico del borde del disco: un anillo suave sobre la superficie. */
export function crearAtmosferaDisco(radioKm: number): Mesh {
  const geometria = new RingGeometry(radioKm * UNIDADES_POR_KM * 0.985, radioKm * UNIDADES_POR_KM * 1.02, 128, 1);
  const material = new MeshBasicMaterial({
    color: new Color("#9ecbff"),
    transparent: true,
    opacity: 0.12,
    blending: AdditiveBlending,
    side: 2,
    depthWrite: false,
  });
  const anillo = new Mesh(geometria, material);
  anillo.rotation.x = -Math.PI / 2;
  anillo.position.y = 0.01;
  return anillo;
}

/** Estrellas: solo el hemisferio superior (el cielo que se ve desde el suelo). */
export function crearEstrellas(radioUnidades = 60, cuantas = 1800): Points {
  const posiciones = new Float32Array(cuantas * 3);
  for (let i = 0; i < cuantas; i += 1) {
    // Distribución uniforme sobre la esfera, recortada al hemisferio de arriba.
    const z = Math.random();
    const phi = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    posiciones[i * 3] = radioUnidades * r * Math.cos(phi);
    posiciones[i * 3 + 1] = radioUnidades * z;
    posiciones[i * 3 + 2] = radioUnidades * r * Math.sin(phi);
  }
  const geometria = new BufferGeometry();
  geometria.setAttribute("position", new Float32BufferAttribute(posiciones, 3));
  const material = new PointsMaterial({
    color: 0xdfe8ff,
    size: 0.35,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  return new Points(geometria, material);
}

/**
 * Disco del sol o de la luna: un punto de tamaño fijo en píxeles (el Sol mide
 * 0,53°, unos 6-8 px; una esfera se vería como un cuadrado). Se dibuja en el
 * fragment, como en la web y en Godot.
 */
export function crearLuminaria(tipo: "sun" | "moon", pixeles = 11): Points {
  const geometria = new BufferGeometry();
  geometria.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
  const material = new ShaderMaterial({
    uniforms: {
      color: { value: new Color(tipo === "sun" ? "#fff6dc" : "#e6ecf7") },
      halo: { value: new Color(tipo === "sun" ? "#ffd27a" : "#c9d6ee") },
      px: { value: pixeles * Math.min(window.devicePixelRatio, 2) },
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
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float nucleo = smoothstep(0.5, 0.36, d);
        float brillo = smoothstep(0.5, 0.0, d) * 0.45;
        vec3 c = mix(halo, color, nucleo);
        gl_FragColor = vec4(c, max(nucleo, brillo));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
  });
  const punto = new Points(geometria, material);
  punto.renderOrder = 20;
  punto.frustumCulled = false;
  return punto;
}

/** Coloca una luminaria en la escena a partir de su posición de modelo (km). */
export function colocarLuminaria(objeto: { position: Vector3 } | undefined, posicionKm: readonly number[], alturaMinima = 1): void {
  if (!objeto) return;
  const v: Vector3 = aThree(posicionKm);
  if (v.length() < alturaMinima) v.setLength(alturaMinima);
  objeto.position.copy(v);
}

