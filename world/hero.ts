/**
 * hero.ts — Capitán Cénit, el héroe de Explorar. Figura procedural de traje
 * amarillo, capa azul y un sol en el pecho; su complexión sale del genoma de
 * AI-Creative (`hero-profile.ts`). Mira hacia −z, con los pies en el origen.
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
import { HERO_PROFILE } from "./hero-profile";

/** Estatura del genoma: escala las alturas de la figura base (1,72 m). */
const S = HERO_PROFILE.stature;
/** Altura de los ojos de la figura, para que la mirada salga de ellos. */
export const HERO_EYES = { y: 1.605 * S, z: -0.105, apart: 0.05 } as const;
/** Centro del cuerpo: sobre él se tumba al volar. */
export const HERO_PIVOT = 1.02 * S;

const paint = (color: number, roughness: number, metalness: number, glow = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness, side: DoubleSide, emissive: color, emissiveIntensity: glow });

export function createHero(): Group {
  const C = HERO_PROFILE.colors;
  const figure = new Group();
  // La figura gira y sube; `body` se inclina, con los brazos y la capa aparte.
  const body = new Group();
  body.name = "body";
  body.position.y = HERO_PIVOT;
  figure.add(body);
  const joint = (name: string, x: number, y: number, z = 0) => {
    const group = new Group();
    group.name = name;
    group.position.set(x, y * S - HERO_PIVOT, z);
    body.add(group);
    return group;
  };
  const place = (mesh: Mesh, x: number, y: number, z: number, parent: Group = body) => {
    mesh.position.set(x, y * S - HERO_PIVOT, z);
    parent.add(mesh);
    return mesh;
  };
  const suit = paint(C.suit, 0.36, 0.28, 0.07);
  const suitShade = paint(C.suitShade, 0.5, 0.2, 0.03);
  const blue = paint(C.boots, 0.4, 0.22, 0.08);
  const capeMat = paint(C.cape, 0.5, 0.06, 0.12);
  const skin = paint(C.skin, 0.62, 0.02, 0.05);
  const hair = paint(C.hair, 0.82, 0.02, 0.04);
  const eyeMat = new MeshStandardMaterial({
    color: C.eye,
    roughness: 0.25,
    metalness: 0,
    emissive: C.eye,
    emissiveIntensity: 0.6,
  });

  const add = (
    geometry: BufferGeometry,
    material: MeshStandardMaterial,
    x: number,
    y: number,
    z = 0,
    parent: Group = body,
  ) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    place(mesh, x, y, z, parent);
    return mesh;
  };

  // --- piernas: cápsulas con músculo, botas altas y pie ---
  const leg = (side: -1 | 1) => {
    const group = joint(`leg${side}`, side * 0.1, 0, 0);
    const hip = side * 0.012;
    const thigh = add(new CapsuleGeometry(0.098 * HERO_PROFILE.pelvisWidth, 0.36, 5, 12), suit, hip, 0.77, 0, group);
    thigh.scale.z = 1.04;
    add(new CapsuleGeometry(0.076, 0.3, 5, 10), suit, hip, 0.4, 0, group);
    add(new CapsuleGeometry(0.086, 0.14, 4, 12), blue, hip, 0.19, 0, group); // caña de la bota
    add(new SphereGeometry(0.075, 12, 8), suitShade, hip, 0.585, -0.012, group); // rodilla
    const foot = add(new CapsuleGeometry(0.07, 0.13, 4, 10), blue, hip, 0.065, -0.055, group);
    foot.rotation.x = Math.PI / 2;
    foot.scale.set(1.12, 1, 0.92);
    return group;
  };
  leg(-1);
  leg(1);

  // --- tronco en V: ancho de hombros y pecho, cintura estrecha ---
  const chest = add(
    new CylinderGeometry(0.205 * HERO_PROFILE.torsoWidth, 0.14 * HERO_PROFILE.pelvisWidth, 0.42, 22),
    suit,
    0,
    1.24,
    0,
  );
  chest.scale.z = 0.62 * HERO_PROFILE.torsoDepth;
  for (const side of [-1, 1]) {
    const pec = add(new SphereGeometry(0.105 * HERO_PROFILE.torsoWidth, 16, 12), suit, side * 0.093 * HERO_PROFILE.torsoWidth, 1.31, -0.118 * HERO_PROFILE.torsoDepth);
    pec.scale.set(1.06, 0.82, 0.6);
    const abs = add(new SphereGeometry(0.04, 10, 8), suitShade, side * 0.048, 1.15, -0.1);
    abs.scale.set(0.95, 0.72, 0.42);
    const abs2 = add(new SphereGeometry(0.038, 10, 8), suitShade, side * 0.046, 1.065, -0.095);
    abs2.scale.set(0.95, 0.72, 0.42);
  }
  // Trapecio y cuello.
  add(new SphereGeometry(0.1 * HERO_PROFILE.torsoWidth, 14, 10), suit, 0, 1.44, 0.008).scale.set(1.75, 0.55, 0.82);
  const neck = add(new CylinderGeometry(0.068 * HERO_PROFILE.neckWidth, 0.078 * HERO_PROFILE.neckWidth, 0.16, 14), skin, 0, 1.5, 0);
  neck.scale.z = HERO_PROFILE.neckDepth;

  // Cinturón azul con hebilla de sol y trusa.
  add(new SphereGeometry(0.148 * HERO_PROFILE.pelvisWidth, 16, 10), blue, 0, 0.94, 0).scale.set(1, 0.62, 0.68 * HERO_PROFILE.torsoDepth);
  const belt = add(new CylinderGeometry(0.158 * HERO_PROFILE.pelvisWidth, 0.16 * HERO_PROFILE.pelvisWidth, 0.075, 22), blue, 0, 1.005, 0);
  belt.scale.z = 0.7 * HERO_PROFILE.torsoDepth;
  const buckle = new Mesh(new CircleGeometry(0.042, 20), new MeshBasicMaterial({ color: C.emblem, side: DoubleSide }));
  buckle.rotation.y = Math.PI;
  place(buckle, 0, 1.005, -0.113 * HERO_PROFILE.torsoDepth);
  const buckleCore = new Mesh(new CircleGeometry(0.02, 16), new MeshBasicMaterial({ color: C.emblemCore, side: DoubleSide }));
  buckleCore.rotation.y = Math.PI;
  place(buckleCore, 0, 1.005, -0.115 * HERO_PROFILE.torsoDepth);

  // --- brazos: hombro, bíceps, antebrazo y guante, en un gozne por lado ---
  for (const side of [-1, 1] as const) {
    const shoulderX = side * 0.228 * HERO_PROFILE.torsoWidth;
    add(new SphereGeometry(0.098 * HERO_PROFILE.torsoWidth, 16, 12), suit, shoulderX, 1.385, 0).scale.set(1.05, 0.95, 0.95);
    const arm = joint(`arm${side}`, shoulderX, 1.385);
    const upper = add(new CapsuleGeometry(0.066 * HERO_PROFILE.torsoWidth, 0.24, 5, 12), suit, 0, 0, 0, arm);
    upper.position.set(side * 0.03, -0.16, 0);
    upper.rotation.z = side * 0.11;
    add(new SphereGeometry(0.062, 12, 9), suit, side * 0.05, -0.33, 0, arm);
    const fore = add(new CapsuleGeometry(0.055 * HERO_PROFILE.torsoWidth, 0.2, 5, 10), suit, 0, 0, 0, arm);
    fore.position.set(side * 0.06, -0.46, 0);
    fore.rotation.z = side * 0.05;
    add(new CylinderGeometry(0.058, 0.062, 0.07, 12), blue, side * 0.063, -0.585, 0, arm); // broche del guante
    const glove = add(new SphereGeometry(0.074, 12, 9), blue, side * 0.068, -0.65, 0, arm);
    glove.scale.set(0.95, 1.1, 0.9);
  }

  // --- cabeza: cráneo, mandíbula, pelo con rizo, orejas, nariz y ojos ---
  const head = joint("head", 0, 1.6);
  const skull = add(new SphereGeometry(0.115, 24, 18), skin, 0, 1.6, 0, head);
  skull.scale.set(0.92, 1.1, 0.98);
  const jaw = add(new SphereGeometry(0.09, 16, 12), skin, 0, 1.55, -0.02, head);
  jaw.scale.set(0.95, 0.9, 0.95);
  const cap = add(new SphereGeometry(0.119, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, 1.607, 0.012, head);
  cap.scale.set(0.93, 1.08, 0.99);
  const curl = add(new SphereGeometry(0.035, 10, 8), hair, 0.012, 1.697, -0.072, head);
  curl.scale.set(1.1, 0.7, 0.8);
  for (const side of [-1, 1] as const) {
    add(new SphereGeometry(0.026, 8, 6), skin, side * 0.107, 1.6, 0.005, head).scale.set(0.5, 1, 0.75); // oreja
    add(new SphereGeometry(0.019, 12, 8), eyeMat, side * HERO_EYES.apart, HERO_EYES.y, HERO_EYES.z, head); // ojo
    const pupil = new Mesh(new SphereGeometry(0.009, 8, 6), hair); // pupila
    place(pupil, side * HERO_EYES.apart, HERO_EYES.y, HERO_EYES.z - 0.013, head);
  }
  add(new SphereGeometry(0.018, 10, 8), skin, 0, 1.6, -0.112, head).scale.set(0.85, 1.15, 1); // nariz
  const mouth = new Mesh(new SphereGeometry(0.02, 10, 6), hair); // boca
  mouth.scale.set(1.5, 0.22, 0.5);
  place(mouth, 0, 1.565, -0.094, head);
  body.userData.eyeMaterial = eyeMat;

  // Emblema propio: un sol, en el pecho.
  const chestZ = -0.148 * HERO_PROFILE.torsoDepth - 0.004;
  for (const [radius, color, z] of [
    [0.098, C.emblem, chestZ],
    [0.058, C.emblemCore, chestZ - 0.004],
    [0.024, C.emblem, chestZ - 0.008],
  ] as const) {
    const badge = new Mesh(new CircleGeometry(radius, 28), new MeshBasicMaterial({ color, side: DoubleSide }));
    badge.rotation.y = Math.PI;
    place(badge, 0, 1.315, z);
  }

  // --- capa: se abre y se aparta de la espalda según baja ---
  const cloth = new PlaneGeometry(1, 1.2, 10, 16);
  const pos = cloth.getAttribute("position");
  for (let i = 0; i < pos.count; i += 1) {
    const down = 0.5 - pos.getY(i) / 1.2; // 0 en los hombros, 1 abajo
    const x = pos.getX(i) * (0.46 + 0.42 * down);
    pos.setXYZ(i, x, -down * 1.2, 0.1 * down * down + 0.035 * Math.sin(x * 15) * down);
  }
  cloth.computeVertexNormals();
  const cape = joint("cape", 0, 1.45, 0.125);
  const sheet = add(cloth, capeMat, 0, 0, 0, cape);
  sheet.position.set(0, 0, 0);
  // Sol también en la capa, a la espalda.
  const back = new Mesh(new CircleGeometry(0.11, 28), new MeshBasicMaterial({ color: C.emblem, side: DoubleSide }));
  cape.add(back);
  back.position.set(0, -0.34, 0.085);
  const backCore = new Mesh(new CircleGeometry(0.062, 24), new MeshBasicMaterial({ color: C.emblemCore, side: DoubleSide }));
  cape.add(backCore);
  backCore.position.set(0, -0.34, 0.088);

  figure.userData.eyeMaterial = eyeMat;
  return figure;
}

/**
 * Los dos rayos de la mirada, de longitud unidad hacia −z desde los ojos.
 * `Landscape` los escala a la distancia del objetivo y los orienta hacia él.
 */
export function createLaser(length = 1): Group {
  const beams = new Group();
  beams.position.set(0, HERO_EYES.y - HERO_PIVOT, HERO_EYES.z);
  for (const side of [-1, 1]) {
    for (const [radius, color, opacity] of [
      [0.012, 0xffffff, 1],
      [0.038, 0xff2a2a, 0.55],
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
  /** Cabeceo de la vista (grados): inclina la figura en vuelo. */
  pitch?: number;
  /** Disparando el láser: ojos encendidos. */
  firing?: boolean;
}

/** Acerca la figura a su postura; `time` en segundos mueve la capa y el flotar. */
export function poseHero(figure: Group, pose: Pose, dt: number, time: number): void {
  const body = figure.getObjectByName("body")!;
  const armForward = figure.getObjectByName("arm1")!;
  const armBack = figure.getObjectByName("arm-1")!;
  const legForward = figure.getObjectByName("leg1")!;
  const legBack = figure.getObjectByName("leg-1")!;
  const cape = figure.getObjectByName("cape")!;
  const blend = Math.min(1, dt * 7);
  const prone = pose.airborne && pose.soaring ? 1 : 0;
  const pitch = ((pose.pitch ?? 0) * Math.PI) / 180;
  // En vuelo la figura se tumba hacia delante; mirando arriba se endereza.
  const tilt = prone * (-1.25 + Math.max(-0.45, Math.min(0.55, pitch * 0.6)));
  body.rotation.x += (tilt - body.rotation.x) * blend;
  const hover = pose.airborne && !pose.soaring ? Math.sin(time * 2.2) * 0.05 : 0;
  body.position.y = HERO_PIVOT + hover;
  armForward.rotation.x += (Math.PI * prone - armForward.rotation.x) * blend;
  armForward.rotation.z += (-0.12 * prone - armForward.rotation.z) * blend;
  armBack.rotation.x += (0.32 * prone - armBack.rotation.x) * blend;
  armBack.rotation.z += (0.16 * prone - armBack.rotation.z) * blend;
  const flutterLegs = pose.airborne ? Math.sin(time * 5.5) * 0.06 : 0;
  legForward.rotation.x += ((0.05 * prone + flutterLegs) - legForward.rotation.x) * blend;
  legBack.rotation.x += ((-0.06 * prone - flutterLegs) - legBack.rotation.x) * blend;
  const flutter = pose.airborne ? Math.sin(time * (prone ? 17 : 5)) * (prone ? 0.09 : 0.05) : 0;
  cape.rotation.x += (-0.42 * prone + flutter - cape.rotation.x) * Math.min(1, dt * 14);
  const eyeMat = body.userData.eyeMaterial as MeshStandardMaterial | undefined;
  if (eyeMat) {
    const firing = pose.firing === true;
    eyeMat.color.setHex(firing ? HERO_PROFILE.colors.eyeFire : HERO_PROFILE.colors.eye);
    eyeMat.emissive.setHex(firing ? HERO_PROFILE.colors.eyeFire : HERO_PROFILE.colors.eye);
    eyeMat.emissiveIntensity += ((firing ? 2.6 : 0.6) - eyeMat.emissiveIntensity) * Math.min(1, dt * 12);
  }
}
