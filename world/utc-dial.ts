/**
 * utc-dial.ts — las 24 horas sobre el mapa: cada meridiano lleva la hora UTC a la
 * que el Sol pasa por él (12 en Greenwich, crece hacia el oeste = sentido horario
 * en el disco), con el borde y una aguja en el meridiano donde ahora es mediodía.
 * La aguja señala, por tanto, el número de la hora UTC actual.
 */

import { BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, LineSegments, type Vector3 } from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { dialLng, noonLng } from "../core/dates";
import { zoneLng } from "../core/zones";
import { latLngToScene, raisePoint, type Shape } from "../core/world-geometry";
import { aThree } from "./space";

/** Latitud de los rótulos en cada forma, visible mirando desde arriba. */
const LABEL_LAT: Record<Shape, number> = { sphere: 48, disc: 5, rect: 0 };
/** Latitud de los indicativos de zona (UTC±N), más al sur que los números. */
const ZONE_LAT: Record<Shape, number> = { sphere: 33, disc: -12, rect: -20 };
/** Separación del suelo, para que las montañas no tapen las líneas (km). */
const LIFT_KM = 180;
const STEP_LAT = 5;
const EDGE_LAT = 85;

export class UtcDial {
  readonly group = new Group();
  private shape: Shape | null = null;
  private readonly labels: CSS2DObject[] = [];
  private readonly hand = new Line(new BufferGeometry(), new LineBasicMaterial({ color: 0xff9a4d }));
  /** Indicativos de huso estándar (UTC−11 … UTC+12) en el meridiano de cada uno. */
  private readonly zoneTags: CSS2DObject[] = [];

  constructor(private readonly radius: number) {
    this.group.visible = false;
    this.hand.frustumCulled = false;
  }

  /**
   * `zoneMinutes`: desfase de la zona elegida respecto a UTC. Los números son siempre
   * la hora UTC del Sol; la zona solo resalta su indicativo `UTC±N`.
   */
  show(on: boolean, shape: Shape, hours: number, zoneMinutes = 0): void {
    this.group.visible = on;
    if (on && shape !== this.shape) this.build(shape);
    for (const label of [...this.labels, ...this.zoneTags]) label.visible = on;
    if (!on) return;
    // Resalta el número bajo la aguja.
    const now = Math.round(hours) % 24;
    this.labels.forEach((label, hour) => label.element.classList.toggle("now", hour === now));
    // Y el indicativo de la zona elegida (el huso entero más cercano).
    const active = Math.max(-11, Math.min(12, Math.round(zoneMinutes / 60)));
    this.zoneTags.forEach((tag, i) => {
      const on = i - 11 === active;
      tag.element.classList.toggle("active", on);
      // El resaltado siempre lleva el nombre completo: UTC+2.
      if (on && tag.element.dataset.full) tag.element.textContent = tag.element.dataset.full;
      else if (!on && tag.element.dataset.short) tag.element.textContent = tag.element.dataset.short;
    });
    // Un pelo por encima de las líneas fijas, para que no se confundan.
    this.hand.geometry.setAttribute("position", new Float32BufferAttribute(this.meridian(shape, noonLng(hours), 1.3), 3));
  }

  /** En el globo, los rótulos de la cara oculta no se ven. */
  face(camera: Vector3): void {
    if (!this.group.visible || this.shape !== "sphere") return;
    for (const label of [...this.labels, ...this.zoneTags]) label.visible = label.position.dot(camera) > label.position.lengthSq();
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
    this.zoneTags.length = 0;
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
    // Segunda fila: indicativos de zona estándar, en otra latitud para no pisar los números.
    for (let n = -11; n <= 12; n += 1) {
      const text = document.createElement("span");
      text.className = "utc-zone";
      // En el rectángulo los husos están muy juntos: sin «UTC» salvo en el cero.
      const prefix = shape === "rect" ? "" : "UTC";
      text.textContent = n === 0 ? "UTC" : n === 12 ? `${prefix}±12` : `${prefix}${n > 0 ? "+" : "−"}${Math.abs(n)}`;
      text.dataset.short = text.textContent;
      text.dataset.full = n === 0 ? "UTC" : n === 12 ? "UTC±12" : `UTC${n > 0 ? "+" : "−"}${Math.abs(n)}`;
      const tag = new CSS2DObject(text);
      tag.position.copy(this.point(shape, ZONE_LAT[shape], zoneLng(n * 60), 1.3));
      this.zoneTags.push(tag);
      this.group.add(tag);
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
    this.group.add(new LineSegments(geometry, new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })), this.hand);
  }
}
