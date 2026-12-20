/**
 * clouds.ts — las nubes de Explorar: dónde están lo dice `core/clouds.ts`, el
 * mismo que pinta el mapa. Siguen la curvatura.
 */

import { CanvasTexture, Color, Group, Sprite, SpriteMaterial } from "three";
import { CLOUD_CELL_M, cloudsAround } from "../core/clouds";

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
  update(lat: number, lng: number, height: number, daylight: number): number;
  dispose(): void;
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
    dispose() {
      map.dispose();
      for (const sprite of sprites) sprite.material.dispose();
    },
    update(lat, lng, height, daylight) {
      const near = cloudsAround(lat, lng, RADIUS);
      let veil = 0;
      sprites.forEach((sprite, i) => {
        const cloud = near[i];
        sprite.visible = cloud !== undefined;
        if (!cloud) return;
        const { x, z, wide, lift } = cloud;
        const d = Math.hypot(x, z);
        const y = CLOUD_BASE_M + lift * 500 - (d * d) / (2 * EARTH_M);
        sprite.position.set(x, y, z);
        sprite.scale.set(wide, wide * 0.42, 1);
        const fade = Math.min(1, Math.max(0, (CLOUD_CELL_M * RADIUS - d) / (CLOUD_CELL_M * 2)));
        sprite.material.opacity = 0.75 * fade;
        sprite.material.color.lerpColors(night, noon, daylight);
        const inside = 1 - Math.hypot(d / (wide * 0.4), (height - y) / (wide * 0.14));
        veil = Math.max(veil, Math.min(1, Math.max(0, inside * 2)));
      });
      return veil;
    },
  };
}
