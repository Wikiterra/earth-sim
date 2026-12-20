/**
 * hero-rig.ts — reproduce y mezcla los clips del héroe (GLB de Character-Studio)
 * y les suma lo que depende del momento: la mirada y el viraje.
 */

import { AnimationMixer, Quaternion, Vector3, type AnimationAction, type AnimationClip, type Object3D } from "three";
import { CLIPS, clipWeights, strideRate, type Clip, type Motion } from "../core/hero-blend";

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

export interface HeroPose extends Motion {
  /** Cabeceo de la vista (rad). */
  look: number;
  /** Alabeo del viraje (rad), positivo a la derecha. */
  bank: number;
}

export interface HeroRig {
  apply(pose: HeroPose, dt: number): void;
}

/** Hueso al que se le suma un giro por encima del clip. */
function additive(model: Object3D, name: string) {
  const bone = model.getObjectByName(name);
  if (!bone?.parent) return null;
  const parent = bone.parent.getWorldQuaternion(new Quaternion());
  return { bone, parent, inverse: parent.clone().invert(), clean: bone.quaternion.clone() };
}

/** `model` es el clon del GLB todavía sin colocar: su espacio es el de la figura. */
export function createHeroRig(model: Object3D, animations: AnimationClip[]): HeroRig {
  model.updateMatrixWorld(true);
  const mixer = new AnimationMixer(model);
  const actions = new Map<Clip, AnimationAction>();
  for (const name of CLIPS) {
    const clip = animations.find((a) => a.name === name);
    if (!clip) continue;
    const action = mixer.clipAction(clip);
    action.setEffectiveWeight(name === "idle" ? 1 : 0).play();
    actions.set(name, action);
  }
  mixer.update(0);
  const spine = additive(model, "spine03");
  const head = additive(model, "head");
  const offset = new Quaternion();
  const turn = new Quaternion();

  const add = (part: ReturnType<typeof additive>, pitch: number, yaw: number) => {
    if (!part) return;
    part.clean.copy(part.bone.quaternion);
    turn.setFromAxisAngle(Y, yaw);
    offset.setFromAxisAngle(X, pitch).premultiply(turn);
    // q = P⁻¹ · giro · P · clip
    part.bone.quaternion.premultiply(part.parent).premultiply(offset).premultiply(part.inverse);
  };

  return {
    apply(pose, dt) {
      const target = clipWeights(pose);
      const k = 1 - Math.exp(-dt * 10);
      for (const [name, action] of actions) {
        action.setEffectiveWeight(action.getEffectiveWeight() + (target[name] - action.getEffectiveWeight()) * k);
      }
      // La zancada va con las pisadas: dos pasos (2π) por vuelta del clip.
      for (const name of ["walk", "run"] as const) {
        const action = actions.get(name);
        if (action) action.timeScale = (strideRate(name === "run") / (2 * Math.PI)) * action.getClip().duration;
      }
      // El mezclador no reescribe lo que no cambia: se le devuelve el hueso limpio.
      for (const part of [spine, head]) if (part) part.bone.quaternion.copy(part.clean);
      mixer.update(dt);
      // Vira primero la mirada y luego el tronco.
      add(spine, 0, -pose.bank * 0.25);
      add(head, pose.look * 0.5, -pose.bank * 0.6);
    },
  };
}
