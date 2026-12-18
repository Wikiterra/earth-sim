/**
 * horizonte.ts — dibujo del horizonte geométrico y refractado sobre la vista a
 * pie (port de `earth-sim-godot/ui/horizon_overlay.gd`).
 *
 * El horizonte visto desde el ojo es un círculo a la misma profundidad en cada
 * acimut, así que en pantalla es una curva que baja hacia los lados (la
 * "herradura"). Los ángulos salen de `core/physics.ts` (oráculo physics.json).
 */

import { horizonScreenOffset } from "../core/physics";

const PASOS_CURVA = 160;
const GEOMETRICO = "rgba(140, 204, 255, 0.85)";
const REFRACTADO = "rgba(255, 217, 77, 0.9)";
const NIVEL_OJO = "rgba(255, 255, 255, 0.75)";

export interface OpcionesHorizonte {
  fovDeg: number;
  pitchRad: number;
  headingDeg: number;
  /** Caída del horizonte bajo el nivel del ojo, en radianes. */
  dipGeometrico: number;
  dipRefractado: number;
  /** Rótulo de la línea de nivel del ojo; sin él no se dibuja. */
  nivelOjo?: string;
  /** ¿Tapa el relieve la línea del horizonte en este acimut absoluto? */
  bloqueado?: (azimutDeg: number, dipRad: number) => boolean;
}

export function dibujarHorizonte(
  ctx: CanvasRenderingContext2D,
  ancho: number,
  alto: number,
  opciones: OpcionesHorizonte,
): void {
  ctx.clearRect(0, 0, ancho, alto);
  if (ancho <= 0 || alto <= 0) return;
  const focal = alto / 2 / Math.tan(((opciones.fovDeg * Math.PI) / 180) / 2);
  // Solo se muestrean los acimuts que caben: con el telescopio el campo es de
  // décimas de grado y repartir los pasos en 162° no dejaría ningún punto.
  const semiancho = Math.min(0.45 * Math.PI, Math.atan(ancho / 2 / focal) * 1.3);
  const cx = ancho / 2;
  const cy = alto / 2;
  const margen = 2;

  const curva = (dip: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    let puntos: Array<[number, number]> = [];
    const volcar = () => {
      if (puntos.length > 1) {
        ctx.beginPath();
        puntos.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();
      }
      puntos = [];
    };
    for (let i = 0; i <= PASOS_CURVA; i += 1) {
      const phi = semiancho * ((2 * i) / PASOS_CURVA - 1);
      const phiGrados = (phi * 180) / Math.PI;
      const azimut = ((opciones.headingDeg + phiGrados) % 360 + 360) % 360;
      const offset = horizonScreenOffset(focal, opciones.pitchRad, dip, phi);
      if (!Number.isFinite(offset.x) || !Number.isFinite(offset.y)) {
        volcar();
        continue;
      }
      const x = cx + offset.x;
      const y = cy + offset.y;
      const fuera = x < -margen || x > ancho + margen || y < -margen || y > alto + margen;
      if (fuera || opciones.bloqueado?.(azimut, dip)) {
        volcar();
        continue;
      }
      puntos.push([x, y]);
    }
    volcar();
  };

  if (opciones.nivelOjo) {
    ctx.setLineDash([6, 5]);
    curva(0, NIVEL_OJO);
    ctx.setLineDash([]);
    const y = cy + horizonScreenOffset(focal, opciones.pitchRad, 0, 0).y;
    if (y > 12 && y < alto) {
      ctx.fillStyle = NIVEL_OJO;
      ctx.font = "12px system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(opciones.nivelOjo, ancho - 92, y - 5);
    }
  }
  curva(opciones.dipGeometrico, GEOMETRICO);
  curva(opciones.dipRefractado, REFRACTADO);
}
