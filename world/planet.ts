/**
 * planet.ts — el mundo entero visto desde el aire, en Explorar. Usa el material
 * del mapa general, sobre una malla sin el relieve exagerado del mapa (mismos colores, día y noche y escala) y lo coloca, en metros, con el punto del
 * observador justo debajo del héroe. Lleva el domo como límite del cielo.
 */

import {
  BoxGeometry,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Matrix4,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
  WireframeGeometry,
} from "three";
import { latLngToScene, type Shape } from "../core/world-geometry";
import { aThree, UNITS_PER_KM } from "./space";
import { buildGeometry } from "./surface";

/** A partir de esta altura (m) se ve el planeta; el paisaje local se apaga más arriba. */
export const PLANET_FROM_M = 5_000;
export const LOCAL_GROUND_TO_M = 40_000;
/** Metros por unidad de la escena del mapa. */
const METERS_PER_UNIT = 1000 / UNITS_PER_KM;

export interface PlanetState {
  WorldShape: Shape;
  ObserverLat: number;
  ObserverLong: number;
  DomeSize: number;
  DomeHeight: number;
  WalkAltitude: number;
}

export class Planet {
  readonly group = new Group();
  private readonly surface = new Mesh<BufferGeometry, Material>();
  private readonly dome = new LineSegments(
    new BufferGeometry(),
    new LineBasicMaterial({ color: 0x8aa4c8, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  private source: ShaderMaterial | null = null;
  private domeKey = "";
  private shape: Shape | null = null;
  private reach = 0;

  constructor(private readonly radiusKm: number) {
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
    this.surface.frustumCulled = false;
    this.dome.frustumCulled = false;
    this.group.add(this.surface, this.dome);
  }

  /** Distancia (m) hasta la que la cámara tiene que ver; 0 si no se ve. */
  get farthest(): number {
    return this.group.visible ? this.reach : 0;
  }

  /** `elevation`: metros del suelo del observador sobre el mar. */
  update(state: PlanetState, material: ShaderMaterial, elevation: number): void {
    const altitude = state.WalkAltitude;
    this.group.visible = altitude > PLANET_FROM_M;
    if (!this.group.visible) return;
    if (this.shape !== state.WorldShape) {
      this.shape = state.WorldShape;
      this.surface.geometry.dispose();
      this.surface.geometry = buildGeometry(state.WorldShape, this.radiusKm);
    }
    if (material !== this.source) {
      this.source = material;
      // Mismos uniformes (sol, luna, textura), sin el hueco del parche de detalle del mapa.
      const own = new ShaderMaterial({
        uniforms: { ...material.uniforms, hole: { value: new Vector4(2, 2, -1, -1) } },
        vertexShader: material.vertexShader,
        fragmentShader: material.fragmentShader,
        side: material.side,
      });
      this.surface.material = own;
    }

    const shape = state.WorldShape;
    const radius = this.radiusKm;
    const at = (lat: number, lng: number) => aThree(latLngToScene(shape, radius, lat, lng));
    const here = at(state.ObserverLat, state.ObserverLong);
    const up = shape === "sphere" ? here.clone().normalize() : new Vector3(0, 1, 0);
    // El norte del sitio, medido sobre la propia proyección.
    const step = state.ObserverLat > 89.9 ? -0.01 : 0.01;
    const north = at(state.ObserverLat + step, state.ObserverLong).sub(here).multiplyScalar(Math.sign(step));
    north.addScaledVector(up, -north.dot(up)).normalize();
    const east = new Vector3().crossVectors(north, up);
    // En el paisaje: este = +x, arriba = +y, norte = −z.
    const turn = new Matrix4().makeBasis(east, up, north.clone().negate()).transpose();
    // Algo hundido: el suelo local, mientras dura, va por delante.
    const sink = Math.max(800 + Math.max(elevation, 0), altitude * 0.004);
    this.group.matrix
      .makeTranslation(0, -sink, 0)
      .multiply(new Matrix4().makeScale(METERS_PER_UNIT, METERS_PER_UNIT, METERS_PER_UNIT))
      .multiply(turn)
      .multiply(new Matrix4().makeTranslation(-here.x, -here.y, -here.z));
    this.group.matrixWorldNeedsUpdate = true;
    this.placeDome(state, here.length());
    const extent = shape === "sphere" ? radius / Math.PI : state.DomeSize * radius;
    this.reach = (extent * 2 + state.DomeHeight) * 1000 + altitude * 2;
  }

  private placeDome(state: PlanetState, surfaceRadius: number): void {
    const key = `${state.WorldShape}|${state.DomeSize}|${state.DomeHeight}`;
    if (key === this.domeKey) return;
    this.domeKey = key;
    const radius = this.radiusKm * UNITS_PER_KM;
    const height = state.DomeHeight * UNITS_PER_KM;
    let shape: BufferGeometry;
    if (state.WorldShape === "sphere") shape = new SphereGeometry(surfaceRadius + height, 36, 18);
    else if (state.WorldShape === "rect") shape = new BoxGeometry(radius, height, radius * 2, 8, 4, 16).translate(0, height / 2, 0);
    else {
      const wide = radius * state.DomeSize;
      shape = new SphereGeometry(1, 36, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(wide, height, wide);
    }
    this.dome.geometry.dispose();
    this.dome.geometry = new WireframeGeometry(shape);
    shape.dispose();
  }

  dispose(): void {
    // Los uniformes son del mapa: aquí solo lo propio.
    this.surface.geometry.dispose();
    if (this.source) (this.surface.material as Material).dispose();
    this.dome.geometry.dispose();
    (this.dome.material as Material).dispose();
  }
}
