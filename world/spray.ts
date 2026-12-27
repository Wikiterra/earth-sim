/** spray.ts — el agua que levanta el héroe al pasar a ras, a los dos lados. */

import { BufferAttribute, BufferGeometry, CanvasTexture, Points, PointsMaterial } from "three";
import { GRAVITY_MPS2 } from "../core/flight";

const DROPS = 360;

export interface Spray {
  points: Points;
  /** `course` en radianes; `strength` 0..1 (0: no sale agua nueva); `splash`, chapuzón en el sitio, 0..1. */
  update(dt: number, course: number, strength: number, splash?: number): void;
  dispose(): void;
}

/** Gota redonda y difusa: sin ella los puntos salen cuadrados. */
export function dropTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  const fill = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 32, 32);
  return new CanvasTexture(canvas);
}

export function createSpray(): Spray {
  const positions = new Float32Array(DROPS * 3).fill(-10);
  const velocities = new Float32Array(DROPS * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const points = new Points(
    geometry,
    new PointsMaterial({ map: dropTexture(), color: "#e8f2ff", size: 0.28, transparent: true, opacity: 0.75, depthWrite: false }),
  );
  points.frustumCulled = false;
  points.visible = false;
  let next = 0;
  let alive = 0;

  return {
    points,
    dispose() {
      (points.material as PointsMaterial).map?.dispose();
    },
    update(dt, course, strength, splash = 0) {
      if (strength > 0) alive = 1.5;
      else alive -= dt;
      points.visible = alive > 0;
      if (!points.visible) return;
      const ahead = { x: Math.sin(course), z: -Math.cos(course) };
      // Nacen gotas a los lados, se abren, suben y quedan atrás.
      for (let n = Math.round(strength * dt * 400); n > 0; n -= 1) {
        const i = next * 3;
        next = (next + 1) % DROPS;
        const side = Math.random() < 0.5 ? -1 : 1;
        const out = splash ? 0.2 + Math.random() * 0.8 : 0.8 + Math.random() * 1.4;
        const along = splash ? Math.random() * 1.6 - 0.8 : 8 - Math.random() * 10;
        positions[i] = -ahead.z * side * out + ahead.x * along;
        positions[i + 1] = 0;
        positions[i + 2] = ahead.x * side * out + ahead.z * along;
        const push = (1.5 + Math.random() * 3) * (1 + splash);
        const drag = splash ? 0 : 4 + Math.random() * 8;
        velocities[i] = -ahead.z * side * push - ahead.x * drag;
        velocities[i + 1] = splash ? (2 + Math.random() * 4) * (1 + 1.6 * splash) : 4 + Math.random() * 9 * strength;
        velocities[i + 2] = ahead.x * side * push - ahead.z * drag;
      }
      for (let i = 0; i < DROPS * 3; i += 3) {
        velocities[i + 1]! -= GRAVITY_MPS2 * dt;
        positions[i]! += velocities[i]! * dt;
        positions[i + 1]! += velocities[i + 1]! * dt;
        positions[i + 2]! += velocities[i + 2]! * dt;
        // Lo que vuelve al agua se esconde bajo ella.
        if (positions[i + 1]! < 0) positions[i + 1] = -10;
      }
      geometry.getAttribute("position").needsUpdate = true;
    },
  };
}
