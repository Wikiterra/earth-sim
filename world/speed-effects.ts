/**
 * speed-effects.ts — estela de velocidad del héroe: cono de vapor, anillos de
 * pulso supersónicos que salen hacia atrás y dos vórtices laterales en hélice.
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
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  TorusGeometry,
} from "three";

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
  /** Nivel actual 0..1 de la estela (para pruebas y depuración). */
  readonly intensity: number;
}

const RINGS = 3;
const HELIX_POINTS = 44;
const HELIX_TURNS = 1.9;
const MACH1_MPS = 343;
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

export function speedIntensity(flying: boolean, turbo: boolean, speed: number): number {
  if (!flying || speed <= 25) return 0;
  return clamp((speed - 25) / 150, 0.25, 1) + (turbo ? 0.4 : 0);
}

export function isSupersonic(speed: number, sound = MACH1_MPS): boolean {
  return speed >= sound;
}

export function createSpeedEffects(): SpeedEffects {
  const group = new Group();
  group.name = "speed-fx";
  group.visible = false;

  // Cono de vapor: punta hacia delante (+Y), abierto hacia atrás.
  const coneMat = new MeshBasicMaterial({
    color: 0xd9ecff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  const cone = new Mesh(new ConeGeometry(0.42, 1.5, 26, 1, true), coneMat);
  cone.position.y = 0.3;
  cone.renderOrder = 5;
  group.add(cone);

  // Anillos de pulso: viajan de delante hacia atrás creciendo.
  const ringGeometry = new TorusGeometry(1, 0.022, 8, 40);
  ringGeometry.rotateX(Math.PI / 2);
  const rings = Array.from({ length: RINGS }, () => {
    const material = new MeshBasicMaterial({
      color: 0xaee6ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const mesh = new Mesh(ringGeometry, material);
    mesh.renderOrder = 6;
    group.add(mesh);
    return { mesh, material };
  });

  // Vórtices laterales: una hélice por lado, de los hombros hacia atrás.
  const vortices = ([-1, 1] as const).map((side) => {
    const positions = new Float32Array(HELIX_POINTS * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    const material = new LineBasicMaterial({
      color: 0xc6ecff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const line = new Line(geometry, material);
    line.frustumCulled = false;
    line.renderOrder = 6;
    group.add(line);
    return { side, geometry, positions, material };
  });

  let level = 0;

  const update = (dt: number, motion: SpeedMotion) => {
    const target = speedIntensity(motion.flying, motion.turbo, motion.speed);
    level += (clamp(target, 0, 1.4) - level) * Math.min(1, dt * 5);
    if (level < 0.02) {
      group.visible = false;
      return;
    }
    group.visible = true;
    const supersonic = isSupersonic(motion.speed, motion.sound);
    const pulse = supersonic ? 1 : 0.45;

    // Cono de vapor palpitante.
    const coneLevel = clamp(level, 0, 1);
    coneMat.opacity = coneLevel * (0.05 + 0.04 * pulse + 0.025 * Math.sin(motion.time * 22));
    const coneScale = 0.92 + 0.06 * Math.sin(motion.time * 17) + (motion.turbo ? 0.06 : 0);
    cone.scale.set(coneScale, 1 + 0.04 * Math.sin(motion.time * 13), coneScale);

    // Anillos supersónicos: cada uno sale del torso y se va hacia atrás.
    rings.forEach(({ mesh, material }, i) => {
      const t = (motion.time * (supersonic ? 1.45 : 0.8) + i / RINGS) % 1;
      const stretch = supersonic ? 1 : 0.45;
      mesh.position.set(0, 0.42 - t * 2.3, 0);
      const radius = 0.28 + t * (0.55 + 0.18 * level);
      mesh.scale.set(radius, 1, radius);
      material.opacity = (1 - t) * (1 - t) * 0.5 * pulse * clamp(level, 0, 1) * stretch;
      material.color.setRGB(0.72 + 0.28 * (1 - t), 0.9, 1);
    });

    // Hélices laterales: giran y se abren según salen hacia atrás, a los costados.
    for (const vortex of vortices) {
      const { side, positions, geometry, material } = vortex;
      const spin = motion.time * (motion.turbo ? 11 : 7.5) * side + 0.8;
      const trail = 2.5 + level * 0.4;
      for (let k = 0; k < HELIX_POINTS; k += 1) {
        const t = k / (HELIX_POINTS - 1);
        const radius = 0.045 + t * (0.09 + 0.05 * level);
        const angle = spin + t * Math.PI * 2 * HELIX_TURNS;
        const x = side * (0.36 + 0.07 * t + Math.cos(angle) * radius);
        const y = 0.05 - t * trail;
        const z = Math.sin(angle) * radius;
        positions[k * 3] = x;
        positions[k * 3 + 1] = y;
        positions[k * 3 + 2] = z;
      }
      const attribute = geometry.getAttribute("position") as BufferAttribute;
      attribute.needsUpdate = true;
      material.opacity = clamp(level, 0, 1) * (0.22 + 0.2 * pulse) * (1 - 0.15 * Math.sin(motion.time * 9 + side));
    }
  };

  return {
    group,
    update,
    get intensity() {
      return level;
    },
  };
}
