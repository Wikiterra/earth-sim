/**
 * cape.ts — la capa del héroe como tela real: malla Verlet de 10×13 nodos en el
 * espacio local del cuerpo (donde el cuerpo solo se inclina con `rotation.x`).
 *
 * La primera fila queda cosida a los hombros. Cada paso integra gravedad
 * (convertida al espacio del cuerpo, así cuelga al andar y flota al volar
 * tumbado), el viento de la marcha o del vuelo y una turbulencia suave; luego
 * se relajan las distancias de la malla (estructurales, diagonales y de flexión)
 * y se recalcan las normales. Es barata: 130 nodos y 3 pasadas por fotograma.
 */

import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { HERO_PROFILE } from "./hero-profile";

const COLS = 9;
const ROWS = 12;
/** Estrecha en los hombros y abierta en el bajo. */
const HALF_TOP = 0.17;
const HALF_HEM = 0.31;
const widthAt = (row: number) => HALF_TOP + (HALF_HEM - HALF_TOP) * (row / ROWS) ** 0.8;
const LENGTH = 1.16;
const GRAVITY = 9.8;
/** Holgura mínima hacia delante (local −z) para no atravesar la espalda. */
const MIN_Z = -0.02;
const ITERATIONS = 4;

export interface CapeMotion {
  time: number;
  /** Inclinación del cuerpo (`body.rotation.x`, rad). */
  tilt: number;
  phase: "walk" | "jump" | "fly";
  /** Avance 0..1 sobre el suelo. */
  move: number;
  /** Velocidad de vuelo en el aire (m/s). */
  speed: number;
  turbo: boolean;
}

export interface CapeRig {
  group: Group;
  update(dt: number, motion: CapeMotion): void;
}

interface Link {
  a: number;
  b: number;
  rest: number;
}

export function capeGrid(): { columns: number; rows: number; restX: number; restY: number } {
  return { columns: COLS + 1, rows: ROWS + 1, restX: (2 * HALF_TOP) / COLS, restY: LENGTH / ROWS };
}

/** Índice de un nodo en la malla (fila 0 = hombros). */
export const capeIndex = (col: number, row: number) => row * (COLS + 1) + col;

export function createCape(): CapeRig {
  const W = COLS + 1;
  const H = ROWS + 1;
  const count = W * H;
  const restY = LENGTH / ROWS;

  const points: Vector3[] = [];
  const previous: Vector3[] = [];
  const anchors: Vector3[] = [];
  for (let row = 0; row < H; row += 1) {
    for (let col = 0; col < W; col += 1) {
      const across = (col / COLS) * 2 - 1;
      const x = across * widthAt(row);
      // El bajo cae en pico por el centro; los pliegues nacen en los hombros.
      const y = -row * restY * (1.06 - 0.12 * across * across);
      const z = 0.035 * Math.sin(col * 2.1) * (row / ROWS);
      const p = new Vector3(x, y, z);
      points.push(p.clone());
      previous.push(p.clone());
      if (row === 0) anchors.push(new Vector3(x, 0, 0));
    }
  }

  // Enlaces: pares, diagonales y flexión a dos pasos.
  const links: Link[] = [];
  const addLink = (a: number, b: number) => links.push({ a, b, rest: points[a]!.distanceTo(points[b]!) });
  for (let row = 0; row < H; row += 1) {
    for (let col = 0; col < W; col += 1) {
      const i = capeIndex(col, row);
      if (col + 1 < W) addLink(i, capeIndex(col + 1, row));
      if (row + 1 < H) addLink(i, capeIndex(col, row + 1));
      if (col + 1 < W && row + 1 < H) addLink(i, capeIndex(col + 1, row + 1));
      if (col > 0 && row + 1 < H) addLink(i, capeIndex(col - 1, row + 1));
      if (col + 2 < W) addLink(i, capeIndex(col + 2, row));
      if (row + 2 < H) addLink(i, capeIndex(col, row + 2));
    }
  }

  const geometry = new BufferGeometry();
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) points[i]!.toArray(positions, i * 3);
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const indices: number[] = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const a = capeIndex(col, row);
      const b = capeIndex(col + 1, row);
      const c = capeIndex(col, row + 1);
      const d = capeIndex(col + 1, row + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new MeshStandardMaterial({
    color: HERO_PROFILE.colors.cape,
    roughness: 0.48,
    metalness: 0.05,
    emissive: HERO_PROFILE.colors.cape,
    emissiveIntensity: 0.07,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const group = new Group();
  group.name = "cape";
  group.add(mesh);

  const acceleration = new Vector3();
  let currentTilt = 0;

  const pinAnchors = () => {
    for (let col = 0; col < W; col += 1) points[col]!.copy(anchors[col]!);
  };

  const update = (dt: number, motion: CapeMotion) => {
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;
    currentTilt += (motion.tilt - currentTilt) * Math.min(1, step * 10);
    const sinT = Math.sin(currentTilt);
    const cosT = Math.cos(currentTilt);
    // Gravedad en el espacio del cuerpo (el cuerpo solo gira en X).
    const gx = 0;
    const gy = -GRAVITY * cosT;
    const gz = GRAVITY * sinT;
    // Viento local: al andar, brisa y vaivén; al volar, chorro hacia atrás y sustentación.
    let windX = 0;
    let windY = 0;
    let windZ = 0;
    let flutter = 0.45 + motion.move * 0.65;
    if (motion.phase === "fly") {
      const air = Math.min(Math.max(motion.speed, 0), 400);
      const force = (0.6 + air * 0.075) * (motion.turbo ? 1.45 : 1);
      windX = Math.sin(motion.time * 2.3) * force * 0.25;
      windY = -force * 3.1;
      windZ = force * 1.35;
      flutter = 0.9 + force * 0.85;
    } else if (motion.phase === "jump") {
      windY = 0.6;
      windZ = 1.4;
    } else {
      windX = Math.sin(motion.time * 5.2) * motion.move * 2.4;
      windY = -motion.move * 0.4;
      windZ = 0.6 + motion.move * 1.7;
    }
    const damp = 0.984; // fricción por paso
    const sub = step > 0.024 ? 2 : 1;
    const h = step / sub;
    for (let row = 1; row < H; row += 1) {
      for (let col = 0; col < W; col += 1) {
        const i = capeIndex(col, row);
        const p = points[i]!;
        const prev = previous[i]!;
        const phaseTime = motion.time * 4.4 + row * 0.62 + col * 0.55;
        const wave = Math.sin(phaseTime) * flutter + Math.sin(phaseTime * 1.7 + col) * flutter * 0.35;
        const waveX = Math.cos(motion.time * 3.6 + row * 0.5 - col * 0.4) * flutter * 0.8;
        acceleration.set(windX + gx + waveX, windY + gy + wave * 0.35, windZ + gz + wave);
        for (let s = 0; s < sub; s += 1) {
          const vx = (p.x - prev.x) * damp;
          const vy = (p.y - prev.y) * damp;
          const vz = (p.z - prev.z) * damp;
          prev.copy(p);
          p.x += vx + acceleration.x * h * h;
          p.y += vy + acceleration.y * h * h;
          p.z += vz + acceleration.z * h * h;
        }
        if (p.z < MIN_Z) p.z = MIN_Z;
        if (p.y > 0.03) p.y = 0.03;
      }
    }
    pinAnchors();
    for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
      for (const link of links) {
        const a = points[link.a]!;
        const b = points[link.b]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dy, dz) || 1e-6;
        const diff = (length - link.rest) / length;
        const anchorA = link.a < W;
        const anchorB = link.b < W;
        if (anchorA && anchorB) continue;
        if (anchorA) {
          b.x -= dx * diff;
          b.y -= dy * diff;
          b.z -= dz * diff;
        } else if (anchorB) {
          a.x += dx * diff;
          a.y += dy * diff;
          a.z += dz * diff;
        } else {
          const halfX = dx * diff * 0.5;
          const halfY = dy * diff * 0.5;
          const halfZ = dz * diff * 0.5;
          a.x += halfX;
          a.y += halfY;
          a.z += halfZ;
          b.x -= halfX;
          b.y -= halfY;
          b.z -= halfZ;
        }
      }
      pinAnchors();
      for (let i = W; i < count; i += 1) {
        const p = points[i]!;
        if (p.z < MIN_Z) p.z = MIN_Z;
        if (p.y > 0.03) p.y = 0.03;
      }
    }
    const array = geometry.getAttribute("position") as BufferAttribute;
    for (let i = 0; i < count; i += 1) points[i]!.toArray(array.array as Float32Array, i * 3);
    array.needsUpdate = true;
    geometry.computeVertexNormals();
  };

  return { group, update };
}
