/**
 * horizon.ts — dibujo del horizonte geométrico y refractado sobre la vista a
 * pie (port de `earth-sim-godot/ui/horizon_overlay.gd`).
 *
 * El horizonte visto desde el ojo es un círculo a la misma profundidad en cada
 * acimut, así que en pantalla es una curva que baja hacia los lados (la
 * "herradura"). Los ángulos salen de `core/physics.ts` (oráculo physics.json).
 */

import { horizonScreenOffset } from "../core/physics";

const CURVE_SAMPLES = 160;
const GEOMETRIC_COLOR = "rgba(140, 204, 255, 0.85)";
const REFRACTED_COLOR = "rgba(255, 217, 77, 0.9)";
const EYE_LEVEL_COLOR = "rgba(255, 255, 255, 0.75)";

export interface HorizonOptions {
  fovDeg: number;
  pitchRad: number;
  headingDeg: number;
  /** Caída del horizonte bajo el nivel del ojo, en radianes. */
  geometricDip: number;
  refractedDip: number;
  /** Rótulo de la línea de nivel del ojo; sin él no se dibuja. */
  eyeLevelLabel?: string;
  /** ¿Tapa el relieve la línea del horizonte en este acimut absoluto? */
  isBlocked?: (azimuthDeg: number, dipRad: number) => boolean;
}

export function drawHorizon(
  ctx: CanvasRenderingContext2D,
  width: number,
  high: number,
  options: HorizonOptions,
): void {
  ctx.clearRect(0, 0, width, high);
  if (width <= 0 || high <= 0) return;
  const focal = high / 2 / Math.tan(((options.fovDeg * Math.PI) / 180) / 2);
  // Solo se muestrean los acimuts que caben: con el telescopio el campo es de
  // décimas de grado y repartir los pasos en 162° no dejaría ningún punto.
  const halfSpan = Math.min(0.45 * Math.PI, Math.atan(width / 2 / focal) * 1.3);
  const cx = width / 2;
  const cy = high / 2;
  const margin = 2;

  const curve = (dip: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    let points: Array<[number, number]> = [];
    const flush = () => {
      if (points.length > 1) {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();
      }
      points = [];
    };
    for (let i = 0; i <= CURVE_SAMPLES; i += 1) {
      const phi = halfSpan * ((2 * i) / CURVE_SAMPLES - 1);
      const phiDeg = (phi * 180) / Math.PI;
      const bearing = ((options.headingDeg + phiDeg) % 360 + 360) % 360;
      const offset = horizonScreenOffset(focal, options.pitchRad, dip, phi);
      if (!Number.isFinite(offset.x) || !Number.isFinite(offset.y)) {
        flush();
        continue;
      }
      const x = cx + offset.x;
      const y = cy + offset.y;
      const outside = x < -margin || x > width + margin || y < -margin || y > high + margin;
      if (outside || options.isBlocked?.(bearing, dip)) {
        flush();
        continue;
      }
      points.push([x, y]);
    }
    flush();
  };

  if (options.eyeLevelLabel) {
    ctx.setLineDash([6, 5]);
    curve(0, EYE_LEVEL_COLOR);
    ctx.setLineDash([]);
    const y = cy + horizonScreenOffset(focal, options.pitchRad, 0, 0).y;
    if (y > 12 && y < high) {
      ctx.fillStyle = EYE_LEVEL_COLOR;
      ctx.font = "12px system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(options.eyeLevelLabel, width - 92, y - 5);
    }
  }
  curve(options.geometricDip, GEOMETRIC_COLOR);
  curve(options.refractedDip, REFRACTED_COLOR);
}
