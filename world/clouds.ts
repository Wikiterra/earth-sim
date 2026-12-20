/**
 * clouds.ts — nubes sueltas para sentir la velocidad al volar. Cada celda del
 * mundo tiene siempre la misma nube (o ninguna), y siguen la curvatura.
 */

import { CanvasTexture, Color, Group, Sprite, SpriteMaterial } from "three";

const CELL_M = 3000;
const RADIUS = 6;
export const CLOUD_BASE_M = 1800;
const EARTH_M = 6_371_000;

const hash = (x: number, z: number, salt: number) => {
  const v = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

function puffTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < 26; i += 1) {
    const x = 50 + hash(i, 1, 2) * 156;
    const y = 52 + hash(i, 3, 4) * 34;
    const r = 18 + hash(i, 5, 6) * 26;
    const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
    fill.addColorStop(0, "rgba(255,255,255,0.5)");
    fill.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = fill;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return new CanvasTexture(canvas);
}

export interface Clouds {
  group: Group;
  /** Coloca las nubes; devuelve 0..1 de cuánta niebla hay por estar dentro de una. */
  update(walked: { x: number; z: number }, height: number, daylight: number): number;
}

export function createClouds(): Clouds {
  const group = new Group();
  group.name = "clouds";
  const map = puffTexture();
  const night = new Color("#2a3450");
  const noon = new Color("#ffffff");
  const sprites = Array.from({ length: (RADIUS * 2 + 1) ** 2 }, () => {
    const sprite = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false }));
    sprite.visible = false;
    group.add(sprite);
    return sprite;
  });

  return {
    group,
    update(walked, height, daylight) {
      const cellX = Math.floor(walked.x / CELL_M);
      const cellZ = Math.floor(walked.z / CELL_M);
      let veil = 0;
      let n = 0;
      for (let dx = -RADIUS; dx <= RADIUS; dx += 1) {
        for (let dz = -RADIUS; dz <= RADIUS; dz += 1) {
          const cx = cellX + dx;
          const cz = cellZ + dz;
          const sprite = sprites[n]!;
          n += 1;
          sprite.visible = hash(cx, cz, 0) < 0.3;
          if (!sprite.visible) continue;
          const x = (cx + hash(cx, cz, 1)) * CELL_M - walked.x;
          const z = (cz + hash(cx, cz, 2)) * CELL_M - walked.z;
          const d = Math.hypot(x, z);
          const wide = 700 + hash(cx, cz, 3) * 900;
          const y = CLOUD_BASE_M + hash(cx, cz, 4) * 500 - (d * d) / (2 * EARTH_M);
          sprite.position.set(x, y, z);
          sprite.scale.set(wide, wide * 0.42, 1);
          const fade = Math.min(1, Math.max(0, (CELL_M * RADIUS - d) / (CELL_M * 2)));
          sprite.material.opacity = 0.75 * fade;
          sprite.material.color.lerpColors(night, noon, daylight);
          const inside = 1 - Math.hypot(d / (wide * 0.4), (height - y) / (wide * 0.14));
          veil = Math.max(veil, Math.min(1, Math.max(0, inside * 2)));
        }
      }
      return veil;
    },
  };
}
