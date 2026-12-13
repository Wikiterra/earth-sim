/**
 * superficie.ts — la superficie del mundo en three.
 *
 * Una rejilla lat/lng cuyos vértices salen de `core/geometria-mundo`; cambiar de
 * forma es regenerar la malla, con la misma textura equirectangular y el mismo
 * sombreado día/noche para las tres.
 *
 * El día/noche sale del punto subsolar (shader), no de una luz real: en disco y
 * rectángulo la malla comparte normal por cara y una luz no daría el terminador.
 */

import type { Texture} from "three";
import { BufferGeometry, Float32BufferAttribute, RepeatWrapping, ShaderMaterial, Vector3 } from "three";
import { GRID_LAT, GRID_LNG, meshNode, type Forma } from "../core/geometria-mundo";
import { aThree } from "./espacio";

/** Albedo que queda en la cara nocturna: casi negro, lo justo para ver el continente. */
export const NIGHT_ALBEDO = 0.035;
/** Relleno de la luna sobre la cara nocturna que mira hacia ella. */
export const MOON_ALBEDO = 0.1;

const VERTICE = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Port de world/surface.gdshader con un ancho de terminador configurable: el
// Sol mide 0,53° y su sombra geométrica es casi dura, así que la penumbra que
// se ve es la atmósfera. `terminator` da esa banda y el halo la redondea.
const FRAGMENTO = /* glsl */ `
varying vec2 vUv;
uniform sampler2D mapa;
uniform vec3 sunDir;
uniform vec3 moonDir;
uniform float moonLit;
uniform float sunOn;
uniform float showShadow;
uniform float terminator;
uniform float nightAlbedo;
uniform float moonAlbedo;

const float TAU = 6.28318530718;
const float PI = 3.141592653589793;

void main() {
  vec3 color = texture2D(mapa, vUv).rgb;
  float day = sunOn;
  float moon = 0.0;
  if (showShadow > 0.5 && sunOn > 0.5) {
    float lng = (vUv.x - 0.5) * TAU;
    float lat = (0.5 - vUv.y) * PI;
    vec3 n = normalize(vec3(cos(lat) * cos(lng), cos(lat) * sin(lng), sin(lat)));
    day = smoothstep(-terminator, terminator, dot(n, sunDir));
    moon = moonLit * max(dot(n, moonDir), 0.0) * (1.0 - day);
  }
  vec3 night = color * (nightAlbedo * sunOn + moonAlbedo * moon);
  gl_FragColor = vec4(mix(night, color, day), 1.0);
}
`;

export interface Superficie {
  geometria: BufferGeometry;
  material: ShaderMaterial;
}

/** Geometría de la superficie para una forma: rejilla lat/lng de 2° de lado. */
export function construirGeometria(forma: Forma, radio: number): BufferGeometry {
  const posiciones: number[] = [];
  const uvs: number[] = [];

  for (let j = 0; j <= GRID_LAT; j += 1) {
    for (let i = 0; i <= GRID_LNG; i += 1) {
      const p = meshNode(forma, radio, i, j);
      const v = aThree(p);
      posiciones.push(v.x, v.y, v.z);
      uvs.push(i / GRID_LNG, j / GRID_LAT);
    }
  }

  const indices: number[] = [];
  const fila = GRID_LNG + 1;
  for (let j = 0; j < GRID_LAT; j += 1) {
    for (let i = 0; i < GRID_LNG; i += 1) {
      const a = j * fila + i;
      const b = a + 1;
      const c = a + fila;
      const d = c + 1;
      // Sentido [a, c, b] y [b, c, d]: la cara mira hacia fuera en las tres
      // formas (Godot usa el contrario porque su frente es horaria).
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometria = new BufferGeometry();
  geometria.setAttribute("position", new Float32BufferAttribute(posiciones, 3));
  geometria.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometria.setIndex(indices);
  geometria.computeBoundingSphere();
  return geometria;
}

/** Material de la superficie: textura equirectangular y día/noche por punto subsolar. */
export function crearMaterial(mapa: Texture | null): ShaderMaterial {
  if (mapa) {
    mapa.wrapS = RepeatWrapping;
    mapa.colorSpace = "srgb";
  }
  return new ShaderMaterial({
    uniforms: {
      mapa: { value: mapa },
      sunDir: { value: new Vector3(1, 0, 0) },
      moonDir: { value: new Vector3(-1, 0, 0) },
      moonLit: { value: 0 },
      sunOn: { value: 1 },
      showShadow: { value: 1 },
      terminator: { value: 0.035 },
      nightAlbedo: { value: NIGHT_ALBEDO },
      moonAlbedo: { value: MOON_ALBEDO },
    },
    vertexShader: VERTICE,
    fragmentShader: FRAGMENTO,
    side: 2, // DoubleSide: la misma malla sirve vista desde arriba y desde fuera
  });
}

export function crearSuperficie(forma: Forma, radio: number, mapa: Texture | null): Superficie {
  return { geometria: construirGeometria(forma, radio), material: crearMaterial(mapa) };
}
