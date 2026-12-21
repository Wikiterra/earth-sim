/**
 * surface.ts — la superficie del mundo en three.
 *
 * Una rejilla lat/lng cuyos vértices salen de `core/geometria-mundo`; cambiar de
 * forma es regenerar la malla, con la misma textura equirectangular y el mismo
 * sombreado día/noche para las tres.
 *
 * El día/noche sale del punto subsolar (shader), no de una luz real: en disco y
 * rectángulo la malla comparte normal por cara y una luz no daría el terminador.
 */

import { paintStrata, THICKNESS_KM } from "../core/strata";
import type { Texture } from "three";
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, RepeatWrapping, ShaderMaterial, Vector3, Vector4, DataTexture, RGBAFormat, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from "three";
import { GRID_LAT, GRID_LNG, latLngToScene, raisePoint, type Shape } from "../core/world-geometry";
import { aThree } from "./space";
import type { Terrain } from "../core/terrain";

/** Albedo que queda en la cara nocturna: casi negro, lo justo para ver el continente. */
export const NIGHT_ALBEDO = 0.2;
/** Relleno de la luna sobre la cara nocturna que mira hacia ella. */
export const MOON_ALBEDO = 0.1;

const VERTEX = /* glsl */ `
attribute vec2 geoUv;
varying vec2 vUv;
varying vec2 vGeo;
void main() {
  vUv = uv;
  vGeo = geoUv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Port de world/surface.gdshader con un ancho de terminador configurable: el
// Sol mide 0,53° y su sombra geométrica es casi dura, así que la penumbra que
// se ve es la atmósfera. `terminator` da esa banda y el halo la redondea.
const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec2 vGeo;
uniform vec4 hole;
uniform sampler2D map;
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
  // Donde hay un parche de detalle, el mapa general no se dibuja.
  if (vGeo.x > hole.x && vGeo.y > hole.y && vGeo.x < hole.z && vGeo.y < hole.w) discard;
  vec3 color = texture2D(map, vUv).rgb;
  float day = sunOn;
  float moon = 0.0;
  if (showShadow > 0.5 && sunOn > 0.5) {
    float lng = (vGeo.x - 0.5) * TAU;
    float lat = (0.5 - vGeo.y) * PI;
    vec3 n = normalize(vec3(cos(lat) * cos(lng), cos(lat) * sin(lng), sin(lat)));
    day = smoothstep(-terminator, terminator, dot(n, sunDir));
    moon = moonLit * max(dot(n, moonDir), 0.0) * (1.0 - day);
  }
  vec3 night = color * (nightAlbedo * sunOn + moonAlbedo * moon);
  gl_FragColor = vec4(mix(night, color, day), 1.0);
}
`;

export interface Surface {
  geometry: BufferGeometry;
  material: ShaderMaterial;
}

/** Cuántas veces más fina es la malla cuando lleva relieve (0,5° de lado). */
const RELIEF_DETAIL = 4;

export interface Relief {
  terrain: Terrain;
  /** Exageración vertical: a escala real las montañas no se ven. */
  scale: number;
}

/** Geometría de la superficie para una forma: rejilla lat/lng de 2°, o más fina con relieve. */
export function buildGeometry(forma: Shape, radius: number, relief?: Relief): BufferGeometry {
  const columns = relief ? GRID_LNG * RELIEF_DETAIL : GRID_LNG;
  const rows = relief ? GRID_LAT * RELIEF_DETAIL : GRID_LAT;
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let j = 0; j <= rows; j += 1) {
    const lat = 90 - (j * 180) / rows;
    for (let i = 0; i <= columns; i += 1) {
      const lng = -180 + (i * 360) / columns;
      let p = latLngToScene(forma, radius, lat, lng);
      if (relief) {
        // El mar queda a ras: solo sube la tierra.
        const km = (Math.max(relief.terrain.elevationAt(lat, lng), 0) / 1000) * relief.scale;
        p = raisePoint(forma, radius, p, km);
      }
      const v = aThree(p);
      positions.push(v.x, v.y, v.z);
      uvs.push(i / columns, j / rows);
    }
  }

  const indexList: number[] = [];
  const row = columns + 1;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < columns; i += 1) {
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      // Sentido [a, c, b] y [b, c, d]: la cara mira hacia fuera en las tres
      // formas (Godot usa el contrario porque su frente es horaria).
      indexList.push(a, c, b, b, c, d);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("geoUv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indexList);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Material de la superficie: textura equirectangular y día/noche por punto subsolar. */
export function createMaterial(map: Texture | null): ShaderMaterial {
  if (map) {
    map.wrapS = RepeatWrapping;
    map.colorSpace = "srgb";
  }
  return new ShaderMaterial({
    uniforms: {
      map: { value: map },
      hole: { value: new Vector4(2, 2, -1, -1) },
      sunDir: { value: new Vector3(1, 0, 0) },
      moonDir: { value: new Vector3(-1, 0, 0) },
      moonLit: { value: 0 },
      sunOn: { value: 1 },
      showShadow: { value: 1 },
      terminator: { value: 0.035 },
      nightAlbedo: { value: NIGHT_ALBEDO },
      moonAlbedo: { value: MOON_ALBEDO },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: 2, // DoubleSide: la misma malla sirve vista desde arriba y desde fuera
  });
}

export function createSurface(forma: Shape, radius: number, map: Texture | null): Surface {
  return { geometry: buildGeometry(forma, radius), material: createMaterial(map) };
}

const RIM_STRETCH = 2;

/**
 * Canto del terreno: el corte de 3.500 km (ver `core/strata.ts`) del disco y del rectángulo. Sin él, vistos de
 * canto, los mundos planos son una hoja de papel sin profundidad. La esfera no
 * lo necesita (se ve como un globo macizo).
 */
export function createRim(forma: Shape, radiusKm: number): Mesh | null {
  if (forma === "sphere") return null;
  const texture = new DataTexture(paintStrata(2048, 256), 2048, 256, RGBAFormat);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  const material = new MeshBasicMaterial({ map: texture, side: 2 });
  const R = radiusKm * 0.001;
  // El doble de alto que a escala: solo el dibujo, las capas siguen siendo las reales.
  const g = THICKNESS_KM * 0.001 * RIM_STRETCH;
  const positions: number[] = [];
  const indexList: number[] = [];
  const uvs: number[] = [];
  let along = 0;

  // Pared vertical por el borde: quads de (0) a (-g). Sin tapa superior, para
  // no pelear en profundidad con la superficie del mapa (que está en y = 0).
  const border: Array<[number, number]> = [];
  if (forma === "disc") {
    for (let i = 0; i <= 128; i += 1) {
      const a = (i / 128) * Math.PI * 2;
      border.push([R * Math.cos(a), R * Math.sin(a)]);
    }
  } else {
    // x en [-R/2, R/2], z en [-R, R]: cuatro esquinas, recorridas en orden.
    const x = R / 2;
    border.push([-x, -R], [x, -R], [x, R], [-x, R], [-x, -R]);
  }

  for (let i = 0; i < border.length; i += 1) {
    const [x, z] = border[i]!;
    positions.push(x, 0, z, x, -g, z);
    const previous = border[i - 1];
    if (previous) along += Math.hypot(x - previous[0], z - previous[1]);
    // El corte se repite cada 8.000 km; la fila 0 de la textura es la superficie.
    uvs.push(along / 8, 0, along / 8, 1);
    if (i > 0) {
      const base = i * 2;
      indexList.push(base - 2, base - 1, base, base, base - 1, base + 1);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indexList);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, material);
  mesh.position.y = -0.001;
  return mesh;
}

