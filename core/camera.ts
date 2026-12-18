/**
 * camera.ts — la cámara orbital al estilo de Google Earth: mira un punto del
 * suelo, que se puede desplazar; gira e inclina alrededor de él, y puede
 * volver la vista sin moverse. Coordenadas de escena: Y arriba, en km.
 */

import { latLngToScene, type Shape } from "./world-geometry";

export type V3 = readonly [number, number, number];

const DEG = Math.PI / 180;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a: V3, b: V3): V3 => add(a, scale(b, -1));
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(...a) || 1));
/** Rodrigues: `v` girado `degrees` alrededor de un eje unitario. */
function turn(v: V3, axis: V3, degrees: number): V3 {
  const c = Math.cos(degrees * DEG);
  const s = Math.sin(degrees * DEG);
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
}

/** Dirección unitaria desde el centro del mundo a la cámara sin desplazar. */
export function eyeDirection(direction: number, height: number): V3 {
  const h = direction * DEG;
  const v = height * DEG;
  return [Math.cos(v) * Math.cos(h), Math.sin(v), -Math.cos(v) * Math.sin(h)];
}

export interface CameraInput {
  shape: Shape;
  /** Radio del globo, o del disco, en km. */
  radius: number;
  direction: number;
  height: number;
  /** Distancia al centro del mundo, ya ajustada por el zoom. */
  distance: number;
  /** Desplazamiento del punto mirado en los mundos planos (km, ejes X y Z). */
  viewX: number;
  viewZ: number;
  /** Inclinación y giro alrededor del punto mirado (grados); solo en la esfera. */
  tilt: number;
  twist: number;
}

export interface Pose {
  eye: V3;
  target: V3;
  up: V3;
}

export function orbitPose(c: CameraInput): Pose {
  const toEye = eyeDirection(c.direction, c.height);
  if (c.shape !== "sphere") {
    const target: V3 = [c.viewX, 0, c.viewZ];
    return { eye: add(target, scale(toEye, c.distance)), target, up: [0, 1, 0] };
  }
  // El punto mirado es el del globo que queda en el centro de la pantalla.
  const target = scale(toEye, c.radius);
  const north: V3 = unit(sub([0, 1, 0], scale(toEye, toEye[1])));
  const east = unit(cross(north, toEye));
  // Inclinar aparta la cámara hacia el sur; girar la lleva alrededor del punto.
  const offset = turn(turn(sub(scale(toEye, c.distance), target), east, c.tilt), toEye, c.twist);
  const up = turn(turn(north, east, c.tilt), toEye, c.twist);
  return { eye: add(target, offset), target, up };
}

/** Acota el punto mirado al mapa plano. */
export function clampView(shape: Shape, radius: number, x: number, z: number): { x: number; z: number } {
  if (shape === "rect") {
    return { x: Math.min(Math.max(x, -radius / 2), radius / 2), z: Math.min(Math.max(z, -radius), radius) };
  }
  if (shape === "disc") {
    const d = Math.hypot(x, z);
    return d <= radius ? { x, z } : { x: (x * radius) / d, z: (z * radius) / d };
  }
  return { x: 0, z: 0 };
}

/**
 * Cuánto se desplaza el punto mirado, sobre el suelo plano, al arrastrar
 * (`dx`, `dy` en km de pantalla): el mapa sigue al dedo.
 */
export function panFlat(direction: number, height: number, dx: number, dy: number): { x: number; z: number } {
  const h = direction * DEG;
  // Ejes del suelo vistos desde la cámara: derecha y «hacia el fondo».
  const right: readonly [number, number] = [-Math.sin(h), -Math.cos(h)];
  const ahead: readonly [number, number] = [-Math.cos(h), Math.sin(h)];
  // Visto de lado, un km de fondo ocupa menos pantalla.
  const depth = dy / Math.max(Math.sin(height * DEG), 0.25);
  return { x: -right[0] * dx + ahead[0] * depth, z: -right[1] * dx + ahead[1] * depth };
}

/**
 * Ángulo en pantalla (grados, horario desde arriba) hacia el norte en los mundos
 * planos. En el disco el norte es el centro, así que depende de lo que se mira;
 * en el centro mismo se toma el del meridiano de Greenwich.
 */
export function northAngle(shape: Shape, direction: number, viewX: number, viewZ: number): number {
  const d = Math.hypot(viewX, viewZ);
  const north: readonly [number, number] = shape === "disc" && d > 1 ? [-viewX / d, -viewZ / d] : [-1, 0];
  const h = direction * DEG;
  const right = -north[0] * Math.sin(h) - north[1] * Math.cos(h);
  const ahead = -north[0] * Math.cos(h) + north[1] * Math.sin(h);
  return Math.atan2(right, ahead) / DEG;
}

/** Acimut de cámara que deja el norte arriba. */
export function northDirection(shape: Shape, viewX: number, viewZ: number): number {
  return -northAngle(shape, 0, viewX, viewZ);
}

/** La vista orbital que deja ese lugar en el centro de la pantalla. */
export function viewAt(shape: Shape, radius: number, lat: number, lng: number) {
  if (shape === "sphere") return { CameraDirection: lng, CameraHeight: lat, ViewTilt: 0, ViewTwist: 0 };
  // El punto del modelo (x, y) está en la escena en (x, −y).
  const [x, y] = latLngToScene(shape, radius, lat, lng);
  return { ViewX: x, ViewZ: -y };
}
