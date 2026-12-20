/**
 * horizon.ts — horizonte geométrico teselado, estilo cyberwave, sobre la vista
 * periscópica (los ojos del héroe, prismáticos, telescopio).
 *
 * Ya no se dibujan el nivel del ojo ni la curva refractada: solo la línea del
 * horizonte geométrico, como una curva de neón cian/magenta con tramos
 * discontinuos, brillo y muescas que cuelgan hacia abajo (teselas).
 *
 * El horizonte visto desde el ojo es un círculo a la misma profundidad en cada
 * acimut, así que en pantalla es una curva que baja hacia los lados (la
 * "herradura"). Los ángulos salen de `core/physics.ts` (oráculo physics.json).
 */

import { horizonScreenOffset } from "../core/physics";

const SAMPLES = 150;

export interface HorizonOptions {
  fovDeg: number;
  pitchRad: number;
  headingDeg: number;
  /** Caída del horizonte geométrico bajo el nivel del ojo, en radianes. */
  geometricDip: number;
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
  const margin = 6;
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= SAMPLES; i += 1) {
    const phi = halfSpan * ((2 * i) / SAMPLES - 1);
    const offset = horizonScreenOffset(focal, options.pitchRad, options.geometricDip, phi);
    if (!Number.isFinite(offset.x) || !Number.isFinite(offset.y)) continue;
    const x = cx + offset.x;
    const y = cy + offset.y;
    if (x < -margin || x > width + margin || y < -margin || y > high + margin) continue;
    points.push({ x, y });
  }
  const count = points.length;
  if (count < 2) return;

  const trace = () => {
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  };

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Halo de neón.
  const glow = ctx.createLinearGradient(0, 0, width, 0);
  glow.addColorStop(0, "#ff4fd8");
  glow.addColorStop(0.5, "#7df9ff");
  glow.addColorStop(1, "#ff4fd8");
  ctx.strokeStyle = glow;
  ctx.shadowColor = "#39e6ff";
  ctx.shadowBlur = 22;
  ctx.globalAlpha = 0.3;
  ctx.lineWidth = 9;
  trace();
  ctx.stroke();

  // Línea principal teselada: tramos largos con huecos, alternando cian y magenta.
  ctx.shadowBlur = 12;
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 2;
  ctx.setLineDash([17, 8]);
  trace();
  ctx.stroke();
  ctx.setLineDash([]);

  // Filete magenta desplazado un píxel: sensación de aberración cromática.
  ctx.strokeStyle = "#ff5fe0";
  ctx.shadowColor = "#ff4fd8";
  ctx.shadowBlur = 8;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 21]);
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y + 1.6) : ctx.lineTo(p.x, p.y + 1.6)));
  ctx.stroke();
  ctx.setLineDash([]);

  // Teselas: muescas verticales que cuelgan de la línea cada ~22 px, con largo alterno.
  ctx.shadowBlur = 6;
  ctx.lineWidth = 1;
  const pattern = [5, 10, 6, 14, 4, 9];
  let travelled = 0;
  let nextTick = 0;
  let tick = 0;
  for (let i = 1; i < count; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment <= 0) continue;
    while (nextTick <= travelled + segment) {
      const t = (nextTick - travelled) / segment;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const length = pattern[tick % pattern.length]!;
      ctx.strokeStyle = tick % 2 === 0 ? "rgba(125, 249, 255, 0.62)" : "rgba(255, 95, 224, 0.58)";
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + length);
      ctx.stroke();
      // Base de la tesela: un punto de luz al final de las muescas más largas.
      if (length >= 10) {
        ctx.fillStyle = tick % 2 === 0 ? "#bffcff" : "#ff9bea";
        ctx.fillRect(x - 1, y + length - 1, 2, 2);
      }
      tick += 1;
      nextTick += 23;
    }
    travelled += segment;
  }
  ctx.restore();
}
