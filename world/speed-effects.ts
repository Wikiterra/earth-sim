/**
 * speed-effects.ts — estela de velocidad del héroe: cono de vapor, anillos de
 * pulso que salen hacia atrás, dos cintas de vapor en hélice y líneas de aire
 * que pasan. Todo crece poco a poco con la velocidad. Dos golpes sueltos: el
 * destello al meter el turbo y la onda al pasar Mach 1.
 *
 * Va colgado de `body`, cuyo eje +Y local es de los pies a la cabeza (y por
 * tanto hacia delante cuando el héroe vuela tumbado). Solo se enciende al
 * avanzar por el aire; con turbo o por encima de Mach 1 (~343 m/s) se marca el
 * pulso supersónico.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  TorusGeometry,
} from "three";
import { speedLevel } from "../core/flight-feel";

export interface SpeedMotion {
  /** Volando tumbado y avanzando. */
  flying: boolean;
  turbo: boolean;
  /** Velocidad de vuelo (m/s). */
  speed: number;
  time: number;
  /** Velocidad del sonido a esa altura (m/s). */
  sound?: number;
}

export interface SpeedEffects {
  group: Group;
  update(dt: number, motion: SpeedMotion): void;
  /** Destello del turbo. */
  kick(): void;
  /** Onda que se abre al pasar Mach 1. */
  shock(): void;
  /** Nivel actual de la estela (para pruebas y depuración). */
  readonly intensity: number;
}

const RINGS = 3;
const RIBBON_STEPS = 40;
const HELIX_TURNS = 1.9;
const STREAKS = 26;
const MACH1_MPS = 343;
const KICK_S = 0.35;
const SHOCK_S = 0.8;
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

export function speedIntensity(flying: boolean, turbo: boolean, speed: number): number {
  const level = flying ? speedLevel(speed) : 0;
  return level > 0 ? level + (turbo ? 0.25 : 0) : 0;
}

export function isSupersonic(speed: number, sound = MACH1_MPS): boolean {
  return speed >= sound;
}

/** Luz que se suma: el negro no se ve, así que el color hace de transparencia. */
const glow = (color: number, vertexColors = false) =>
  new MeshBasicMaterial({ color, vertexColors, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });

export function createSpeedEffects(): SpeedEffects {
  const group = new Group();
  group.name = "speed-fx";
  group.visible = false;
  const add = <T extends Mesh | LineSegments>(object: T): T => {
    object.frustumCulled = false;
    object.renderOrder = 6;
    group.add(object);
    return object;
  };

  // Cono de vapor: punta hacia delante (+Y), y se deshace hacia la boca.
  const coneGeometry = new ConeGeometry(0.42, 1.5, 26, 6, true);
  const height = coneGeometry.getAttribute("position");
  const shade = new Float32Array(height.count * 3);
  for (let i = 0; i < height.count; i += 1) shade.fill(((height.getY(i) + 0.75) / 1.5) ** 1.5, i * 3, i * 3 + 3);
  coneGeometry.setAttribute("color", new BufferAttribute(shade, 3));
  const coneMat = glow(0xd9ecff, true);
  const cone = add(new Mesh(coneGeometry, coneMat));

  // Aros: los de pulso, que viajan hacia atrás, y los dos golpes sueltos.
  const ringGeometry = new TorusGeometry(1, 0.022, 8, 40);
  ringGeometry.rotateX(Math.PI / 2);
  // La onda se abre mucho: su aro, más fino y con más lados.
  const wideRing = new TorusGeometry(1, 0.007, 6, 96);
  wideRing.rotateX(Math.PI / 2);
  const ring = (color: number, shape = ringGeometry) => {
    const material = glow(color);
    return { material, mesh: add(new Mesh(shape, material)) };
  };
  const rings = Array.from({ length: RINGS }, () => ring(0xaee6ff));
  const kickRing = ring(0xffd9a8);
  const shockRing = ring(0xe8f6ff, wideRing);

  // Cintas de vapor: una hélice por lado, de los hombros hacia atrás, que se ensancha y se deshace.
  const ribbons = ([-1, 1] as const).map((side) => {
    const positions = new Float32Array(RIBBON_STEPS * 6);
    const colors = new Float32Array(RIBBON_STEPS * 6);
    const index: number[] = [];
    for (let k = 0; k < RIBBON_STEPS; k += 1) {
      const t = k / (RIBBON_STEPS - 1);
      colors.fill(Math.min(1, t * 8) * (1 - t) ** 1.3, k * 6, k * 6 + 6);
      if (k > 0) index.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2, k * 2 - 1, k * 2 + 1);
    }
    const geometry = new BufferGeometry();
    const attribute = new BufferAttribute(positions, 3);
    geometry.setAttribute("position", attribute);
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    geometry.setIndex(index);
    const material = glow(0xc6ecff, true);
    add(new Mesh(geometry, material));
    return { side, positions, attribute, material };
  });

  // Líneas de aire: rayas paralelas al avance que pasan de largo.
  const streakPositions = new Float32Array(STREAKS * 6);
  const streakColors = new Float32Array(STREAKS * 6);
  const streaks = Array.from({ length: STREAKS }, (_, i) => {
    streakColors.fill(1, i * 6, i * 6 + 3);
    const angle = i * 2.4;
    const radius = 1.1 + ((i * 0.618) % 1) * 2.6;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, phase: (i * 0.371) % 1 };
  });
  const streakGeometry = new BufferGeometry();
  const streakAttribute = new BufferAttribute(streakPositions, 3);
  streakGeometry.setAttribute("position", streakAttribute);
  streakGeometry.setAttribute("color", new BufferAttribute(streakColors, 3));
  const streakMat = new LineBasicMaterial({ color: 0xdff1ff, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
  add(new LineSegments(streakGeometry, streakMat));

  let level = 0;
  let travel = 0;
  let kickAge = Infinity;
  let shockAge = Infinity;

  const update = (dt: number, motion: SpeedMotion) => {
    const target = speedIntensity(motion.flying, motion.turbo, motion.speed);
    level += (target - level) * Math.min(1, dt * 5);
    kickAge += dt;
    shockAge += dt;
    group.visible = level >= 0.02 || kickAge < KICK_S || shockAge < SHOCK_S;
    if (!group.visible) return;
    const strong = clamp(level, 0, 1);
    const supersonic = isSupersonic(motion.speed, motion.sound);
    const pulse = supersonic ? 1 : 0.45;
    const kick = Math.max(0, 1 - kickAge / KICK_S);

    // Cono palpitante: se alarga con la velocidad.
    coneMat.opacity = strong * (0.1 + 0.12 * pulse + 0.03 * Math.sin(motion.time * 22)) + 0.35 * kick;
    const wide = 0.92 + 0.06 * Math.sin(motion.time * 17) + 0.5 * kick;
    const long = 0.8 + 0.7 * strong;
    cone.scale.set(wide, long, wide);
    // La punta se queda en su sitio.
    cone.position.y = 1.05 - 0.75 * long;

    rings.forEach(({ mesh, material }, i) => {
      const t = (motion.time * (supersonic ? 1.45 : 0.8) + i / RINGS) % 1;
      mesh.position.y = 0.42 - t * (2 + 1.5 * strong);
      const radius = 0.28 + t * (0.55 + 0.3 * level);
      mesh.scale.set(radius, 1, radius);
      material.opacity = (1 - t) ** 2 * 0.5 * pulse * strong * (supersonic ? 1 : 0.45);
    });

    // Turbo: un aro cálido que revienta hacia atrás.
    kickRing.mesh.visible = kick > 0;
    const burst = 0.4 + (1 - kick * kick) * 2.4;
    kickRing.mesh.scale.set(burst, 3, burst);
    kickRing.mesh.position.y = -0.3 - (1 - kick) * 1.5;
    kickRing.material.opacity = kick * 0.9;

    // Mach 1: la onda se abre mucho y se queda atrás.
    const shock = clamp(shockAge / SHOCK_S, 0, 1);
    shockRing.mesh.visible = shock < 1;
    const front = 0.5 + 9 * (1 - (1 - shock) ** 2);
    shockRing.mesh.scale.set(front, 12, front);
    shockRing.mesh.position.y = 0.4 - shock * 5;
    shockRing.material.opacity = (1 - shock) ** 1.5 * 0.8;

    const trail = 2.2 + 4 * level;
    for (const { side, positions, attribute, material } of ribbons) {
      const spin = motion.time * (motion.turbo ? 11 : 7.5) * side + 0.8;
      for (let k = 0; k < RIBBON_STEPS; k += 1) {
        const t = k / (RIBBON_STEPS - 1);
        const angle = spin + t * Math.PI * 2 * HELIX_TURNS;
        const radius = 0.05 + t * (0.1 + 0.1 * level);
        const half = 0.012 + t * (0.05 + 0.05 * level);
        const y = 0.05 - t * trail;
        for (let edge = 0; edge < 2; edge += 1) {
          const r = radius + (edge === 0 ? -half : half);
          const at = k * 6 + edge * 3;
          positions[at] = side * (0.36 + 0.07 * t + Math.cos(angle) * r);
          positions[at + 1] = y;
          positions[at + 2] = Math.sin(angle) * r;
        }
      }
      attribute.needsUpdate = true;
      material.opacity = strong * (0.3 + 0.35 * pulse) + 0.3 * kick;
    }

    // Las líneas solo salen ya deprisa, y con el turbo más.
    const rush = clamp((level - 0.35) / 0.9, 0, 1);
    travel = (travel + dt * (0.8 + 2.4 * strong)) % 1;
    const length = 0.5 + 2.6 * rush;
    streaks.forEach(({ x, z, phase }, i) => {
      const y = 4 - ((travel + phase) % 1) * 9;
      streakPositions.set([x, y, z, x, y + length, z], i * 6);
    });
    streakAttribute.needsUpdate = true;
    streakMat.opacity = 0.5 * rush + 0.4 * kick;
  };

  return {
    group,
    update,
    kick() {
      kickAge = 0;
    },
    shock() {
      shockAge = 0;
    },
    get intensity() {
      return level;
    },
  };
}
