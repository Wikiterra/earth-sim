/**
 * utc-dial.ts — las 24 horas sobre el mapa: cada meridiano lleva la hora UTC a la
 * que el Sol pasa por él (12 en Greenwich, crece hacia el oeste = sentido horario
 * en el disco), con el borde y una aguja en el meridiano donde ahora es mediodía.
 * La aguja señala, por tanto, el número de la hora UTC actual.
 */

import { BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, LineSegments, type Vector3 } from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { dialLng, noonLng } from "../core/dates";
import { latLngToScene, raisePoint, type Shape } from "../core/world-geometry";
import { aThree } from "./space";

/** Latitud de los rótulos en cada forma, visible mirando desde arriba. */
const LABEL_LAT: Record<Shape, number> = { sphere: 48, disc: 5, rect: 0 };
/** Separación del suelo, para que las montañas no tapen las líneas (km). */
const LIFT_KM = 180;
const STEP_LAT = 5;
const EDGE_LAT = 85;

export class UtcDial {
  readonly group = new Group();
  private shape: Shape | null = null;
  private readonly labels: CSS2DObject[] = [];
  private readonly hand = new Line(new BufferGeometry(), new LineBasicMaterial({ color: 0xff9a4d }));
  /** Segunda aguja: el meridiano de la zona elegida, con su hora local. */
  private readonly localHand = new Line(new BufferGeometry(), new LineBasicMaterial({ color: 0x4dd2ff }));
  private readonly localText = document.createElement("span");
  private readonly localLabel = new CSS2DObject(this.localText);

  constructor(private readonly radius: number) {
    this.group.visible = false;
    this.hand.frustumCulled = false;
    this.localHand.frustumCulled = false;
    this.localText.className = "utc-hour utc-local";
  }

  /**
   * `local`: meridiano central de la zona elegida y su hora de pared; `null` en UTC,
   * donde la aguja naranja ya dice todo.
   */
  show(on: boolean, shape: Shape, hours: number, local: { lng: number; text: string } | null = null): void {
    this.group.visible = on;
    if (on && shape !== this.shape) this.build(shape);
    for (const label of this.labels) label.visible = on;
    if (!on) return;
    // Resalta el número bajo la aguja.
    const now = Math.round(hours) % 24;
    this.labels.forEach((label, hour) => label.element.classList.toggle("now", hour === now));
    // Un pelo por encima de las líneas fijas, para que no se confundan.
    this.hand.geometry.setAttribute("position", new Float32BufferAttribute(this.meridian(shape, noonLng(hours), 1.3), 3));
    this.localHand.visible = local !== null;
    this.localLabel.visible = local !== null;
    if (local) {
      this.localHand.geometry.setAttribute("position", new Float32BufferAttribute(this.meridian(shape, local.lng, 1.3), 3));
      this.localText.textContent = local.text;
      this.localLabel.position.copy(this.point(shape, LABEL_LAT[shape] + 15, local.lng, 1.6));
    }
  }

  /** En el globo, los rótulos de la cara oculta no se ven. */
  face(camera: Vector3): void {
    if (!this.group.visible || this.shape !== "sphere") return;
    for (const label of this.labels) label.visible = label.position.dot(camera) > label.position.lengthSq();
    if (this.localHand.visible) this.localLabel.visible = this.localLabel.position.dot(camera) > this.localLabel.position.lengthSq();
  }

  private point(shape: Shape, lat: number, lng: number, lift: number): Vector3 {
    return aThree(raisePoint(shape, this.radius, latLngToScene(shape, this.radius, lat, lng), LIFT_KM * lift));
  }

  /** Puntos consecutivos de un meridiano, de sur a norte. */
  private meridian(shape: Shape, lng: number, lift: number): number[] {
    const points: number[] = [];
    for (let lat = -EDGE_LAT; lat <= EDGE_LAT; lat += STEP_LAT) {
      const p = this.point(shape, lat, lng, lift);
      points.push(p.x, p.y, p.z);
    }
    return points;
  }

  private build(shape: Shape): void {
    this.shape = shape;
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      if (child instanceof LineSegments) child.geometry.dispose();
    }
    this.labels.length = 0;
    const segments: number[] = [];
    for (let hour = 0; hour < 24; hour += 1) {
      const lng = dialLng(hour);
      const points = this.meridian(shape, lng, 1);
      for (let i = 3; i < points.length; i += 3) segments.push(...points.slice(i - 3, i + 3));
      const text = document.createElement("span");
      text.className = "utc-hour";
      text.textContent = String(hour);
      const label = new CSS2DObject(text);
      label.position.copy(this.point(shape, LABEL_LAT[shape], lng, 1.3));
      this.labels.push(label);
      this.group.add(label);
    }
    // El círculo exterior de la esfera (en el rectángulo, su borde sur).
    for (let lng = -180; lng < 180; lng += STEP_LAT) {
      for (const at of [lng, lng + STEP_LAT]) {
        const p = this.point(shape, -EDGE_LAT, at, 1);
        segments.push(p.x, p.y, p.z);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(segments, 3));
    this.group.add(new LineSegments(geometry, new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })), this.hand, this.localHand, this.localLabel);
  }
}
