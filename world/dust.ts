/** dust.ts — el anillo de polvo de un aterrizaje fuerte. */

import { DoubleSide, Mesh, MeshBasicMaterial, RingGeometry } from "three";

export interface Dust {
  mesh: Mesh;
  burst(strength: number): void;
  update(dt: number): void;
}

export function createDust(): Dust {
  const material = new MeshBasicMaterial({ color: "#c9bfa8", transparent: true, opacity: 0, side: DoubleSide, depthWrite: false });
  const mesh = new Mesh(new RingGeometry(0.7, 1, 40), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.06;
  mesh.visible = false;
  let age = 1;
  let power = 0;
  return {
    mesh,
    burst(strength) {
      age = 0;
      power = strength;
      mesh.visible = true;
    },
    update(dt) {
      if (!mesh.visible) return;
      age += dt / 0.9;
      mesh.scale.setScalar(0.6 + age * (3 + 9 * power));
      material.opacity = Math.max(0, (1 - age) * (0.18 + 0.3 * power));
      mesh.visible = age < 1;
    },
  };
}
