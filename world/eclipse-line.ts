/**
 * eclipse-line.ts — la trayectoria del eclipse de Sol sobre el mapa y el punto
 * donde está la sombra ahora. Se ve desde unas horas antes hasta unas después.
 */

import { BufferGeometry, CircleGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial } from "three";
import { shadowPath, shadowPoint } from "../core/eclipse-path";
import { nextEclipse, type Eclipse } from "../core/solar";
import { latLngToScene, raisePoint, type Shape } from "../core/world-geometry";
import { aThree } from "./space";

const LIFT_KM = 60;
const WINDOW_DAYS = 4 / 24;

export class EclipseLine {
  readonly group = new Group();
  /** La sombra de la Luna: un disco oscuro tumbado sobre el suelo, no un astro. */
  private readonly spot = new Mesh(
    new CircleGeometry(0.45, 32),
    new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, side: 2 }),
  );
  private line: Line | null = null;
  private drawn = "";
  private eclipse: Eclipse | null = null;
  private searched = Number.NaN;

  constructor(private readonly radius: number) {
    this.group.add(this.spot);
    this.group.visible = false;
  }

  show(on: boolean, shape: Shape, dateTime: number): void {
    // Se busca una vez por hora de simulación, no en cada fotograma.
    const hour = Math.floor(dateTime * 24);
    if (on && hour !== this.searched) {
      this.searched = hour;
      this.eclipse = nextEclipse(dateTime - WINDOW_DAYS);
    }
    const near = on && this.eclipse?.kind === "solar" && Math.abs(this.eclipse.time - dateTime) <= WINDOW_DAYS;
    this.group.visible = near;
    if (!near || !this.eclipse) return;

    const at = (p: { lat: number; lng: number }) =>
      aThree(raisePoint(shape, this.radius, latLngToScene(shape, this.radius, p.lat, p.lng), LIFT_KM));
    const key = `${shape}|${this.eclipse.time.toFixed(4)}`;
    if (key !== this.drawn) {
      this.drawn = key;
      if (this.line) {
        this.group.remove(this.line);
        this.line.geometry.dispose();
      }
      const points = shadowPath(this.eclipse.time).map(at);
      // En los mundos planos un salto de medio mundo es cambiar de borde, no una línea.
      const flat = points.flatMap((p, i) => {
        const q = points[i + 1];
        return q && p.distanceTo(q) < this.radius / 2000 ? [p.x, p.y, p.z, q.x, q.y, q.z] : [];
      });
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(flat, 3));
      this.line = new Line(geometry, new LineBasicMaterial({ color: 0xaab4c4, transparent: true, opacity: 0.7 }));
      this.line.frustumCulled = false;
      this.group.add(this.line);
    }
    const now = shadowPoint(dateTime);
    this.spot.visible = now !== null;
    if (now) {
      this.spot.position.copy(at(now));
      // Tumbado en el suelo: horizontal en los mundos planos, tangente en el globo.
      if (shape === "sphere") this.spot.lookAt(this.spot.position.x * 2, this.spot.position.y * 2, this.spot.position.z * 2);
      else this.spot.rotation.set(-Math.PI / 2, 0, 0);
    }
  }
}
