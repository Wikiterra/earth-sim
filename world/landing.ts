/**
 * landing.ts — la caída del héroe: anillo, polvo y terrones según la fuerza y,
 * solo en las fuertes, un destello y el suelo agrietado. En el agua, un anillo
 * de espuma (las gotas son de `spray.ts`).
 *
 * Todo vive alrededor del punto de caída, que se queda atrás al andar.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  SRGBColorSpace,
} from "three";
import { GRAVITY_MPS2 } from "../core/flight";
import { isHardLanding } from "../core/flight-feel";
import { dropTexture } from "./spray";

const PUFFS = 36;
const CLODS = 48;
const RING_S = 0.9;
const PUFF_S = 1.6;
const FLASH_S = 0.16;
const CRACK_S = 6;

export interface Landing {
  group: Group;
  /** Golpe en tierra; `flash` a falso lo deja sin destello. */
  hit(strength: number, flash: boolean): void;
  /** Chapuzón: solo el anillo, de espuma. */
  splash(strength: number): void;
  update(dt: number): void;
  dispose(): void;
}

/** Grietas que salen del centro, cada vez más finas y con ramas. */
function crackTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = "rgb(12, 9, 6)";
  ctx.lineCap = "round";
  const crack = (x: number, y: number, angle: number, length: number, width: number) => {
    const steps = 5;
    for (let i = 0; i < steps; i += 1) {
      angle += (Math.random() - 0.5) * 0.9;
      const nx = x + (Math.cos(angle) * length) / steps;
      const ny = y + (Math.sin(angle) * length) / steps;
      ctx.lineWidth = width * (1 - i / steps) + 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      if (width > 2 && Math.random() < 0.55) crack(nx, ny, angle + (Math.random() < 0.5 ? -0.8 : 0.8), length * 0.4, width * 0.45);
      x = nx;
      y = ny;
    }
  };
  const arms = 9;
  for (let i = 0; i < arms; i += 1) {
    crack(0, 0, ((i + Math.random() * 0.6) / arms) * 2 * Math.PI, size * (0.3 + Math.random() * 0.17), 6);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Aro difuso: nada por dentro, un frente de polvo y se deshace hacia fuera. */
function ringTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const fill = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, alpha] of [[0.45, 0], [0.78, 1], [1, 0]] as const) fill.addColorStop(at, `rgba(255,255,255,${alpha})`);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

function cloud(count: number, material: PointsMaterial) {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const geometry = new BufferGeometry();
  const attribute = new BufferAttribute(positions, 3);
  geometry.setAttribute("position", attribute);
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  return { points, material, positions, velocities, attribute };
}

const flat = (geometry: PlaneGeometry, material: MeshBasicMaterial, height: number) => {
  const mesh = new Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = height;
  mesh.visible = false;
  return mesh;
};

export function createLanding(): Landing {
  const group = new Group();
  const round = dropTexture();
  const soft = { transparent: true, opacity: 0, depthWrite: false } as const;

  const ringMat = new MeshBasicMaterial({ ...soft, map: ringTexture() });
  const ring = flat(new PlaneGeometry(2.4, 2.4), ringMat, 0.06);
  const flashMat = new MeshBasicMaterial({ ...soft, map: round, color: "#fff3d6", blending: AdditiveBlending });
  const flash = flat(new PlaneGeometry(1, 1), flashMat, 0.08);
  const crackMat = new MeshBasicMaterial({ ...soft });
  const crack = flat(new PlaneGeometry(1, 1), crackMat, 0.03);
  const dust = cloud(PUFFS, new PointsMaterial({ ...soft, map: round, color: "#c4b595", size: 1.5 }));
  const clods = cloud(CLODS, new PointsMaterial({ ...soft, map: round, color: "#4a3a28", size: 0.16 }));
  group.add(crack, ring, flash, dust.points, clods.points);
  group.visible = false;

  let age = Infinity;
  let power = 0;

  const start = (strength: number, color: string) => {
    age = 0;
    power = strength;
    group.visible = true;
    ring.visible = true;
    ringMat.color.set(color);
    flash.visible = crack.visible = dust.points.visible = clods.points.visible = false;
  };

  return {
    group,
    hit(strength, withFlash) {
      start(strength, "#c9bfa8");
      const hard = isHardLanding(strength);
      flash.visible = hard && withFlash;
      if (hard) {
        // La textura se dibuja una vez, la primera caída fuerte; después solo gira.
        crackMat.map ??= crackTexture();
        crackMat.needsUpdate = true;
        crack.visible = true;
        crack.rotation.z = Math.random() * 2 * Math.PI;
        crack.scale.setScalar(2.5 + 5 * strength);
      }
      const throwOut = (c: typeof dust, out: number, up: number) => {
        c.points.visible = true;
        for (let i = 0; i < c.positions.length; i += 3) {
          const angle = Math.random() * 2 * Math.PI;
          const speed = out * (0.35 + Math.random() * 0.65);
          c.positions[i] = Math.cos(angle) * 0.3;
          c.positions[i + 1] = 0.1;
          c.positions[i + 2] = Math.sin(angle) * 0.3;
          c.velocities[i] = Math.cos(angle) * speed;
          c.velocities[i + 1] = up * (0.3 + Math.random() * 0.7);
          c.velocities[i + 2] = Math.sin(angle) * speed;
        }
      };
      throwOut(dust, 2 + 7 * strength, 0.6 + 1.6 * strength);
      if (strength > 0.12) throwOut(clods, 2 + 6 * strength, 3 + 7 * strength);
    },
    splash(strength) {
      start(strength, "#eaf4ff");
    },
    update(dt) {
      if (!group.visible) return;
      age += dt;
      const fade = (life: number) => Math.max(0, 1 - age / life);

      ring.scale.setScalar(0.6 + (age / RING_S) * (3 + 9 * power));
      ringMat.opacity = fade(RING_S) * (0.4 + 0.45 * power);
      ring.visible = age < RING_S;

      flash.scale.setScalar(3 + 9 * (age / FLASH_S) * power);
      flashMat.opacity = fade(FLASH_S) * 0.85;
      flash.visible &&= age < FLASH_S;

      // La grieta aguanta y se borra al final.
      crackMat.opacity = Math.min(1, fade(CRACK_S) * 2) * 0.85;
      crack.visible &&= age < CRACK_S;

      if (dust.points.visible) {
        // El aire frena el polvo enseguida; se queda flotando y se deshace.
        const drag = Math.exp(-3 * dt);
        for (let i = 0; i < dust.positions.length; i += 1) {
          dust.velocities[i]! *= drag;
          dust.positions[i]! += dust.velocities[i]! * dt;
        }
        dust.attribute.needsUpdate = true;
        dust.material.size = 0.8 + 1.6 * Math.min(1, age / PUFF_S) * (0.6 + power);
        dust.material.opacity = fade(PUFF_S) * (0.22 + 0.3 * power);
        dust.points.visible = age < PUFF_S;
      }
      if (clods.points.visible) {
        for (let i = 0; i < clods.positions.length; i += 3) {
          clods.velocities[i + 1]! -= GRAVITY_MPS2 * dt;
          for (let k = 0; k < 3; k += 1) clods.positions[i + k]! += clods.velocities[i + k]! * dt;
          // Al tocar el suelo se paran.
          if (clods.positions[i + 1]! < 0.04) {
            clods.positions[i + 1] = 0.04;
            clods.velocities.fill(0, i, i + 3);
          }
        }
        clods.attribute.needsUpdate = true;
        clods.material.opacity = Math.min(1, fade(CRACK_S / 2) * 3);
        clods.points.visible = age < CRACK_S / 2;
      }
      group.visible = ring.visible || flash.visible || crack.visible || dust.points.visible || clods.points.visible;
    },
    dispose() {
      round.dispose();
      ringMat.map?.dispose();
      crackMat.map?.dispose();
    },
  };
}
