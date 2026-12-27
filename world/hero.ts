/**
 * hero.ts — Capitán Cénit, el héroe de Explorar. Mira hacia −z, con los pies en
 * el origen.
 *
 * El modelo principal es un humano realista de AI-Creative (Character-Studio:
 * maestro MPFB2 horneado con piel, ojos, pelo, cejas y pestañas CC0) en
 * `public/hero/hero.glb`, con dos posturas estáticas: de pie y volando. Se pide
 * al entrar a Explorar, no al cargar la app. Hasta que llega (o si falla) se
 * enseña la figura procedural de reserva, con la paleta y la complexión de
 * `hero-profile.ts`.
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
  SphereGeometry,
  type BufferGeometry,
} from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { createHeroRig, type HeroRig } from "./hero-rig";
import { JUMP_MPS, type HeroPhase } from "../core/flight";
import { createCape, type CapeRig } from "./cape";
import { HERO_PROFILE } from "./hero-profile";

/** Estatura de la figura procedural de reserva. */
const S = HERO_PROFILE.stature;
/** Ojos del modelo realista (m, en coordenadas de la figura): de ahí sale el láser. */
export const HERO_EYES = { y: 1.7272, z: -0.1458, apart: 0.0312 } as const;
/** Centro del cuerpo: sobre él se tumba al volar. */
export const HERO_PIVOT = 1.02;

const paint = (color: number, roughness: number, metalness: number, glow = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness, side: DoubleSide, emissive: color, emissiveIntensity: glow });

/** Figura procedural de reserva (la de antes del modelo realista). */
function createFallback(body: Group): { group: Group; eyeMaterial: MeshStandardMaterial } {
  const C = HERO_PROFILE.colors;
  const fallback = new Group();
  fallback.name = "fallback";
  body.add(fallback);
  const joint = (name: string, x: number, y: number, z = 0) => {
    const group = new Group();
    group.name = name;
    group.position.set(x, y * S - HERO_PIVOT, z);
    fallback.add(group);
    return group;
  };
  const place = (mesh: Mesh, x: number, y: number, z: number, parent: Group = fallback) => {
    mesh.position.set(x, y * S - HERO_PIVOT, z);
    parent.add(mesh);
    return mesh;
  };
  const suit = paint(C.suit, 0.36, 0.28, 0.07);
  const suitShade = paint(C.suitShade, 0.5, 0.2, 0.03);
  const blue = paint(C.boots, 0.4, 0.22, 0.08);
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
    parent: Group = fallback,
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
  return { group: fallback, eyeMaterial: eyeMat };
}

/** Cinturón y emblema del modelo realista, colocados sobre el cuerpo de 1,86 m. */
function createRealDecor(): Group {
  const C = HERO_PROFILE.colors;
  const decor = new Group();
  decor.name = "real-decor";
  const blue = new MeshStandardMaterial({ color: C.boots, roughness: 0.5, metalness: 0.06, side: DoubleSide });
  const emblem = new MeshBasicMaterial({ color: C.emblem, side: DoubleSide });
  const core = new MeshBasicMaterial({ color: C.emblemCore, side: DoubleSide });
  // Banda elíptica abierta alrededor de la cintura.
  const belt = new Mesh(new CylinderGeometry(1, 1, 0.052, 32, 1, true), blue);
  belt.scale.set(0.172, 1, 0.124);
  belt.position.set(0, 1.062, -0.03);
  belt.castShadow = true;
  decor.add(belt);
  const disc = (radius: number, material: MeshBasicMaterial, y: number, z: number) => {
    const mesh = new Mesh(new CircleGeometry(radius, 28), material);
    mesh.rotation.y = Math.PI;
    mesh.position.set(0, y, z);
    decor.add(mesh);
  };
  // Hebilla: sol pequeño en el centro del cinturón.
  disc(0.036, emblem, 1.062, -0.157);
  disc(0.02, core, 1.062, -0.159);
  disc(0.008, emblem, 1.062, -0.161);
  // Sol del pecho.
  disc(0.08, emblem, 1.385, -0.147);
  disc(0.05, core, 1.385, -0.15);
  disc(0.02, emblem, 1.385, -0.153);
  return decor;
}

export function createHero(): Group {
  const figure = new Group();
  // La figura gira y sube; `body` se inclina, con brazos, capa y modelo dentro.
  const body = new Group();
  body.name = "body";
  body.position.y = HERO_PIVOT;
  figure.add(body);
  const { group: fallback, eyeMaterial } = createFallback(body);
  const cape = createCape();
  // Alas de la capa sobre los hombros del modelo procedural (1,45 · S).
  cape.group.position.set(0, 1.45 * S - HERO_PIVOT, 0.125);
  body.add(cape.group);
  body.userData.cape = cape;
  body.userData.fallback = fallback;
  body.userData.eyeMaterial = eyeMaterial;
  figure.userData.eyeMaterial = eyeMaterial;
  return figure;
}

/** GLB realista (malla, esqueleto y clips) cargado una sola vez y clonado. */
let heroModel: Promise<GLTF> | null = null;

function loadHeroModel(): Promise<GLTF> {
  if (!heroModel) {
    heroModel = new GLTFLoader().loadAsync(new URL("hero/hero.glb", document.baseURI).href).catch((error: unknown) => {
      heroModel = null;
      throw error;
    });
  }
  return heroModel;
}

/**
 * Cambia la figura procedural de reserva por el humano realista de
 * Character-Studio. Se puede llamar varias veces: la primera vez que llega
 * instala la malla; si falla la descarga se queda la de reserva.
 */
export async function loadRealHero(figure: Group): Promise<boolean> {
  const body = figure.getObjectByName("body") as Group | null;
  if (!body) return false;
  if (body.userData.realistic === true) return true;
  let source: GLTF;
  try {
    source = await loadHeroModel();
  } catch {
    return false;
  }
  const model = cloneSkinned(source.scene);
  let eyeMaterial: MeshStandardMaterial | null = null;
  model.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    // La esfera envolvente no sigue a los huesos.
    mesh.frustumCulled = false;
    // Geometría y materiales compartidos con el GLB en caché: no se destruyen al salir.
    mesh.userData.shared = true;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material.name === "hero-eye") eyeMaterial = material as MeshStandardMaterial;
    }
  });
  const rig = createHeroRig(model, source.animations);
  // El cinturón y los soles van cosidos a la pelvis y al pecho, para moverse con ellos.
  const decor = createRealDecor();
  model.updateMatrixWorld(true);
  decor.updateMatrixWorld(true);
  for (const piece of [...decor.children]) {
    model.getObjectByName(piece.position.y > 1.2 ? "spine02" : "spine05")?.attach(piece);
  }
  model.position.set(0, -HERO_PIVOT, 0);
  const fallback = body.userData.fallback as Group | undefined;
  if (fallback) fallback.visible = false;
  // La capa nace en los hombros del modelo realista (1,50 m de alto).
  const cape = body.getObjectByName("cape");
  if (cape) cape.position.set(0, 1.5 - HERO_PIVOT, 0.105);
  body.add(model);
  body.userData.realistic = true;
  body.userData.rig = rig;
  if (eyeMaterial) {
    const eyes = eyeMaterial as MeshStandardMaterial;
    eyes.emissive.setHex(0x000000);
    eyes.emissiveIntensity = 0;
    body.userData.eyeMaterial = eyes;
    figure.userData.eyeMaterial = eyes;
  }
  return true;
}

/**
 * Los dos rayos de la mirada, de longitud unidad hacia −z desde los ojos.
 * `Landscape` los escala a la distancia del objetivo y los orienta hacia él.
 */
export function createLaser(length = 1): Group {
  const beams = new Group();
  for (const side of [-1, 1]) {
    // Un grupo por ojo: se coloca en él y se estira hasta la mira.
    const beam = new Group();
    beam.userData.side = side;
    for (const [radius, color, opacity] of [
      [0.012, 0xffffff, 1],
      [0.034, 0xff2a2a, 0.55],
    ] as const) {
      const core = new Mesh(
        new CylinderGeometry(radius, radius, length, 8),
        new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      );
      core.rotation.x = Math.PI / 2;
      core.position.z = -length / 2;
      beam.add(core);
    }
    beams.add(beam);
  }
  beams.visible = false;
  return beams;
}

export interface Pose {
  airborne: boolean;
  /** Avanzando en el aire: tumbado, con los brazos por delante. */
  soaring: boolean;
  /** Fase del héroe: andando, saltando o volando. */
  phase?: HeroPhase;
  /** Avance sobre el suelo, 0..1 (vaivén y trote al andar). */
  move?: number;
  /** Velocidad vertical del salto (m/s), para estirar al subir y recoger al caer. */
  vy?: number;
  /** Turbo puesto: más estela y viento en la capa. */
  turbo?: boolean;
  /** Velocidad de vuelo (m/s): la estela supersónica y el viento de la capa. */
  speed?: number;
  /** Alabeo en los giros (rad), positivo a la derecha. */
  bank?: number;
  /** Cabeceo de la vista (grados): inclina la figura en vuelo. */
  pitch?: number;
  /** Disparando el láser: ojos encendidos. */
  firing?: boolean;
}

interface AnimState {
  walk: number;
  squash: number;
  stretch: number;
  previousPhase: HeroPhase;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** Acerca la figura a su postura; `time` en segundos mueve la capa y el flotar. */
export function poseHero(figure: Group, pose: Pose, dt: number, time: number): void {
  const body = figure.getObjectByName("body")!;
  const blend = Math.min(1, dt * 7);
  const phase: HeroPhase = pose.phase ?? (pose.airborne ? "fly" : "walk");
  const prone = phase === "fly" && pose.soaring ? 1 : 0;
  const pitch = ((pose.pitch ?? 0) * Math.PI) / 180;
  // En vuelo la figura se tumba hacia delante; mirando arriba se endereza.
  // Tumbado sigue la trayectoria: picando va de cabeza y subiendo se endereza.
  const tilt = prone * (-1.3 + clamp(pitch, -1.2, 1.15));
  body.rotation.x += (tilt - body.rotation.x) * blend;

  // --- animación procedural: trote al andar, salto y despegue ---
  const anim: AnimState =
    (body.userData.anim as AnimState | undefined) ?? { walk: 0, squash: 0, stretch: 0, previousPhase: phase };
  body.userData.anim = anim;
  if (anim.previousPhase !== phase) {
    if (phase === "walk" && anim.previousPhase === "jump") anim.squash = 1;
    if (phase === "fly") anim.stretch = 1;
    anim.previousPhase = phase;
  }
  // Una caída fuerte dobla más rato: lo que pasa de 1 es aguante.
  const landed = body.userData.landed as number | undefined;
  if (landed !== undefined) {
    anim.squash = Math.max(anim.squash, 1 + landed * 2);
    body.userData.landed = undefined;
  }
  anim.squash = Math.max(0, anim.squash - dt * 3.5);
  const bend = Math.min(1, anim.squash);
  anim.stretch = Math.max(0, anim.stretch - dt * 2.8);
  const moving = clamp(pose.move ?? 0, 0, 1);
  const walking = phase === "walk" && moving > 0.05 ? moving : 0;
  anim.walk += dt * (6 + 5 * walking);
  const bob = walking ? Math.abs(Math.sin(anim.walk * 1.9)) * 0.042 * walking : 0;
  const sway = walking ? Math.sin(anim.walk * 1.9) * 0.032 * walking : 0;
  // Alabeo por fuera del cabeceo: rueda sobre el eje de avance.
  body.rotation.order = "ZXY";
  body.rotation.z += (sway - (pose.bank ?? 0) - body.rotation.z) * Math.min(1, dt * 12);
  const jumpStretch = phase === "jump" ? clamp((pose.vy ?? 0) / JUMP_MPS, -1, 1) * 0.045 : 0;
  const squash = bend * 0.07;
  const targetY = 1 + jumpStretch + anim.stretch * 0.075 - squash;
  const targetXZ = 1 - jumpStretch * 0.5 - anim.stretch * 0.035 + squash * 0.6;
  const morph = Math.min(1, dt * 14);
  body.scale.y += (targetY - body.scale.y) * morph;
  body.scale.x += (targetXZ - body.scale.x) * morph;
  body.scale.z = body.scale.x;

  const hover = phase === "fly" && !pose.soaring ? Math.sin(time * 2.2) * 0.05 : 0;
  // El despegue da un estirón visible antes de que la figura se tumbe.
  const launch = anim.stretch * 0.16;
  body.position.y = HERO_PIVOT + hover + bob + launch;

  // Capa: tela Verlet con la gravedad del cuerpo, viento de marcha o vuelo.
  const cape = body.userData.cape as CapeRig | undefined;
  if (cape) {
    const speed = Math.abs(pose.speed ?? 0);
    cape.update(dt, {
      time,
      tilt: body.rotation.x,
      phase,
      move: moving,
      speed,
      turbo: pose.turbo === true,
    });
  }

  const eyeMat = body.userData.eyeMaterial as MeshStandardMaterial | undefined;
  const firing = pose.firing === true;
  const rig = body.userData.rig as HeroRig | undefined;
  if (rig) {
    rig.apply(
      {
        phase,
        move: walking,
        turbo: pose.turbo === true,
        soaring: pose.soaring,
        vy: pose.vy ?? 0,
        squash: bend,
        look: pitch,
        bank: phase === "fly" ? (pose.bank ?? 0) : 0,
      },
      dt,
    );
    // La pelvis baja con la flexión: sin esto los pies quedarían en el aire.
    body.position.y -= bend * 0.28;
    // Sin estirar la malla: con esqueleto la flexión la hacen las articulaciones.
    body.scale.set(1, 1, 1);
    if (eyeMat) {
      eyeMat.emissive.setHex(firing ? HERO_PROFILE.colors.eyeFire : 0x000000);
      eyeMat.emissiveIntensity += ((firing ? 2.6 : 0) - eyeMat.emissiveIntensity) * Math.min(1, dt * 12);
    }
    return;
  }

  // Figura procedural de reserva: brazos, piernas y ojos por grupos.
  const armForward = figure.getObjectByName("arm1");
  const armBack = figure.getObjectByName("arm-1");
  const legForward = figure.getObjectByName("leg1");
  const legBack = figure.getObjectByName("leg-1");
  if (armForward && armBack && legForward && legBack) {
    armForward.rotation.x += (Math.PI * prone - armForward.rotation.x) * blend;
    armForward.rotation.z += (-0.12 * prone - armForward.rotation.z) * blend;
    armBack.rotation.x += (Math.PI * prone - armBack.rotation.x) * blend;
    armBack.rotation.z += (0.12 * prone - armBack.rotation.z) * blend;
    const flutterLegs = pose.airborne ? Math.sin(time * 5.5) * 0.06 : 0;
    legForward.rotation.x += ((0.05 * prone + flutterLegs) - legForward.rotation.x) * blend;
    legBack.rotation.x += ((-0.06 * prone - flutterLegs) - legBack.rotation.x) * blend;
  }
  if (eyeMat) {
    eyeMat.color.setHex(firing ? HERO_PROFILE.colors.eyeFire : HERO_PROFILE.colors.eye);
    eyeMat.emissive.setHex(firing ? HERO_PROFILE.colors.eyeFire : HERO_PROFILE.colors.eye);
    eyeMat.emissiveIntensity += ((firing ? 2.6 : 0.6) - eyeMat.emissiveIntensity) * Math.min(1, dt * 12);
  }
}
