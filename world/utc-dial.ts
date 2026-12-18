/**
 * utc-dial.ts — los 24 husos sobre el mapa: el 00 en Greenwich y uno cada 15°
 * hacia el este, hasta el 12 en el antimeridiano y del 23 otra vez al 00.
 */

import { BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, type Vector3 } from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { latLngToScene, raisePoint, type Shape } from "../core/world-geometry";
import { aThree } from "./space";

/** Latitud de los rótulos en cada forma, visible mirando desde arriba. */
const LABEL_LAT: Record<Shape, number> = { sphere: 48, disc: 5, rect: 0 };
/** Separación del suelo, para que las montañas no tapen las líneas (km). */
const LIFT_KM = 180;

export class UtcDial {
  readonly group = new Group();
  private shape: Shape | null = null;
  private readonly labels: CSS2DObject[] = [];

  constructor(private readonly radius: number) {
    this.group.visible = false;
  }

  show(on: boolean, shape: Shape): void {
    if (on && shape !== this.shape) this.build(shape);
    this.group.visible = on;
    for (const label of this.labels) label.visible = on;
  }

  /** En el globo, los rótulos de la cara oculta no se ven. */
  face(camera: Vector3): void {
    if (!this.group.visible || this.shape !== "sphere") return;
    for (const label of this.labels) label.visible = label.position.dot(camera) > label.position.lengthSq();
  }

  private build(shape: Shape): void {
    this.shape = shape;
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      if (child instanceof LineSegments) child.geometry.dispose();
    }
    this.labels.length = 0;
    const at = (lat: number, lng: number) => aThree(raisePoint(shape, this.radius, latLngToScene(shape, this.radius, lat, lng), LIFT_KM));
    const points: number[] = [];
    for (let hour = 0; hour < 24; hour += 1) {
      const meridian = ((hour * 15 + 180) % 360) - 180;
      // Las fronteras del sector van a medio camino entre dos horas.
      const edge = ((hour * 15 + 7.5 + 180) % 360) - 180;
      for (let lat = -85; lat < 85; lat += 5) {
        for (const p of [at(lat, edge), at(lat + 5, edge)]) points.push(p.x, p.y, p.z);
      }
      const text = document.createElement("span");
      text.className = "utc-hour";
      text.textContent = String(hour).padStart(2, "0");
      const label = new CSS2DObject(text);
      label.position.copy(at(LABEL_LAT[shape], meridian));
      this.labels.push(label);
      this.group.add(label);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
    this.group.add(new LineSegments(geometry, new LineBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.75 })));
  }
}
