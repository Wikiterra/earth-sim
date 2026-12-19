/**
 * hero.ts — Capitán Cénit, el personaje de Explorar: héroe propio de traje
 * amarillo, capa azul y un sol en el pecho. Mira hacia −z, con los pies en el origen.
 */

import {
  CapsuleGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  type BufferGeometry,
} from "three";

/** Altura de los ojos de la figura, para que la mirada salga de ellos. */
export const HERO_EYES = { y: 1.99, z: -0.2, apart: 0.075 } as const;
/** Centro del cuerpo: sobre él se tumba al volar. */
export const HERO_PIVOT = 1.1;

const paint = (color: number, roughness = 0.55, metalness = 0.1) =>
  new MeshStandardMaterial({ color, roughness, metalness, side: DoubleSide, emissive: color, emissiveIntensity: 0.3 });

export function createHero(): Group {
  const figure = new Group();
  // La figura gira y sube; `body` se inclina, con los brazos y la capa aparte.
  const body = new Group();
  body.name = "body";
  body.position.y = HERO_PIVOT;
  figure.add(body);
  const joint = (name: string, x: number, y: number, z = 0) => {
    const group = new Group();
    group.name = name;
    group.position.set(x, y - HERO_PIVOT, z);
    body.add(group);
    return group;
  };
  const place = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y - HERO_PIVOT, z);
    body.add(mesh);
  };
  const suit = paint(0xf2b705);
  const dark = paint(0x2450c8);
  const skin = paint(0xd9a066, 0.75, 0);
  const hair = paint(0x1b1410, 0.8, 0);

  const add = (geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    place(mesh, x, y, z);
    return mesh;
  };

  for (const side of [-1, 1]) {
    add(new CapsuleGeometry(0.11, 0.62, 4, 10), suit, side * 0.14, 0.52); // pierna
    add(new CapsuleGeometry(0.125, 0.22, 4, 10), dark, side * 0.14, 0.2); // bota
    add(new SphereGeometry(0.14, 14, 10), suit, side * 0.3, 1.42); // hombro
    const arm = joint(`arm${side}`, side * 0.3, 1.42);
    const upper = add(new CapsuleGeometry(0.075, 0.55, 4, 8), suit, 0, 0); // brazo
    upper.position.set(side * 0.09, -0.33, 0);
    upper.rotation.z = side * 0.13;
    const glove = add(new SphereGeometry(0.085, 10, 8), dark, 0, 0); // guante
    glove.position.set(side * 0.14, -0.72, 0);
    arm.add(upper, glove);
    add(new SphereGeometry(0.022, 8, 6), paint(0xffffff), side * HERO_EYES.apart, HERO_EYES.y, HERO_EYES.z); // ojo
  }

  // Torso en V: ancho en el pecho, estrecho en la cintura.
  add(new CylinderGeometry(0.31, 0.19, 0.6, 18), suit, 0, 1.2).scale.z = 0.68;
  add(new CylinderGeometry(0.21, 0.23, 0.12, 18), dark, 0, 0.86).scale.z = 0.72; // cinturón
  add(new SphereGeometry(0.22, 18, 10), suit, 0, 1.43).scale.set(1.3, 0.55, 0.72); // pectorales
  add(new CylinderGeometry(0.085, 0.1, 0.16, 12), skin, 0, 1.68);
  add(new SphereGeometry(0.21, 20, 16), skin, 0, 1.95).scale.set(0.92, 1.08, 0.95);
  add(new SphereGeometry(0.22, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), hair, 0, 1.99, 0.015);

  // Capa: se abre y se aparta de la espalda según baja.
  const cloth = new PlaneGeometry(1, 1.1, 8, 10);
  const position = cloth.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    const down = 0.5 - position.getY(i) / 1.1; // 0 en los hombros, 1 abajo
    const x = position.getX(i) * (0.42 + 0.3 * down);
    position.setXYZ(i, x, -down * 1.05, 0.04 * Math.sin(x * 16) * down + 0.3 * down * down);
  }
  cloth.computeVertexNormals();
  const cape = joint("cape", 0, 1.52, 0.2);
  const sheet = add(cloth, dark, 0, 0);
  sheet.position.set(0, 0, 0);
  cape.add(sheet);

  // Emblema propio: un sol, en el pecho y en la capa.
  for (const [z, turn] of [
    [-0.225, Math.PI],
    [0.29, 0],
  ] as const) {
    for (const [radius, color, sides] of [
      [0.13, 0xffd84a, 12],
      [0.075, 0xc4161c, 24],
    ] as const) {
      const badge = new Mesh(new CircleGeometry(radius, sides), new MeshBasicMaterial({ color }));
      badge.rotation.y = turn;
      place(badge, 0, 1.33, z + (turn ? -1 : 1) * (radius < 0.1 ? 0.004 : 0));
    }
  }
  return figure;
}

/** Los dos rayos de la mirada, `length` metros al frente. Se giran desde los ojos. */
export function createLaser(length: number): Group {
  const beams = new Group();
  beams.position.set(0, HERO_EYES.y - HERO_PIVOT, HERO_EYES.z);
  for (const side of [-1, 1]) {
    for (const [radius, color, opacity] of [
      [0.012, 0xffffff, 1],
      [0.035, 0xff2a2a, 0.6],
    ] as const) {
      const beam = new Mesh(
        new CylinderGeometry(radius, radius, length, 8),
        new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(side * HERO_EYES.apart, 0, -length / 2);
      beams.add(beam);
    }
  }
  beams.visible = false;
  return beams;
}

export interface Pose {
  airborne: boolean;
  /** Avanzando en el aire: tumbado, con un puño por delante. */
  soaring: boolean;
}

/** Acerca la figura a su postura; `time` en segundos mueve la capa y el flotar. */
export function poseHero(figure: Group, pose: Pose, dt: number, time: number): void {
  const body = figure.getObjectByName("body")!;
  const arm = figure.getObjectByName("arm1")!;
  const cape = figure.getObjectByName("cape")!;
  const blend = Math.min(1, dt * 7);
  const prone = pose.airborne && pose.soaring ? 1 : 0;
  body.rotation.x += (-1.15 * prone - body.rotation.x) * blend;
  arm.rotation.x += (Math.PI * prone - arm.rotation.x) * blend;
  const hover = pose.airborne && !pose.soaring ? Math.sin(time * 2.2) * 0.05 : 0;
  body.position.y = HERO_PIVOT + hover;
  const flutter = pose.airborne ? Math.sin(time * (prone ? 17 : 5)) * (prone ? 0.09 : 0.05) : 0;
  cape.rotation.x += (-0.4 * prone + flutter - cape.rotation.x) * Math.min(1, dt * 14);
}
