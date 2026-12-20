/**
 * hero-rig.ts — mueve el esqueleto del héroe realista con los ángulos de
 * `core/hero-pose.ts`. Cada giro se expresa en los ejes de la figura en reposo,
 * sin depender de cómo esté orientado cada hueso.
 */

import { Quaternion, Vector3, type Bone, type Object3D } from "three";
import { JOINTS, restAngles, type Angles, type Joint } from "../core/hero-pose";

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

interface Part {
  bone: Object3D;
  rest: Quaternion;
  /** Orientación en reposo del padre respecto a la figura, y su inversa. */
  parent: Quaternion;
  inverse: Quaternion;
  side: number;
}

export interface HeroRig {
  /** Acerca el esqueleto a esos ángulos. */
  apply(target: Angles, dt: number): void;
}

/** `model` es el clon del GLB todavía sin colocar: su espacio es el de la figura. */
export function createHeroRig(model: Object3D): HeroRig {
  model.updateMatrixWorld(true);
  const part = (name: string): Part | null => {
    const bone = model.getObjectByName(name) as Bone | undefined;
    if (!bone?.parent) return null;
    const parent = bone.parent.getWorldQuaternion(new Quaternion());
    const x = bone.getWorldPosition(new Vector3()).x;
    return { bone, rest: bone.quaternion.clone(), parent, inverse: parent.clone().invert(), side: Math.sign(x) || 1 };
  };
  // Three quita los puntos a los nombres: `upperarm01.L` llega como `upperarm01L`.
  const parts = {
    spine: part("spine03"),
    neck: part("neck01"),
    head: part("head"),
    shoulderL: part("upperarm01L"),
    shoulderR: part("upperarm01R"),
    elbowL: part("lowerarm01L"),
    elbowR: part("lowerarm01R"),
    hipL: part("upperleg01L"),
    hipR: part("upperleg01R"),
    kneeL: part("lowerleg01L"),
    kneeR: part("lowerleg01R"),
    ankleL: part("footL"),
    ankleR: part("footR"),
  };
  const current = restAngles();
  const pitch = new Quaternion();
  const roll = new Quaternion();

  const turn = (p: Part | null, angle: number, out = 0) => {
    if (!p) return;
    pitch.setFromAxisAngle(X, angle);
    roll.setFromAxisAngle(Z, out * p.side);
    // q = P⁻¹ · (abrir · flexionar) · P · reposo
    p.bone.quaternion.copy(p.inverse).multiply(roll).multiply(pitch).multiply(p.parent).multiply(p.rest);
  };

  return {
    apply(target, dt) {
      const k = 1 - Math.exp(-dt * 16);
      for (const joint of JOINTS) current[joint] += (target[joint as Joint] - current[joint]) * k;
      const a = current;
      turn(parts.spine, a.spine);
      turn(parts.neck, a.neck);
      turn(parts.head, a.head);
      turn(parts.shoulderL, a.shoulderL, a.armOutL);
      turn(parts.shoulderR, a.shoulderR, a.armOutR);
      turn(parts.elbowL, a.elbowL);
      turn(parts.elbowR, a.elbowR);
      turn(parts.hipL, a.hipL, a.legOutL);
      turn(parts.hipR, a.hipR, a.legOutR);
      turn(parts.kneeL, a.kneeL);
      turn(parts.kneeR, a.kneeR);
      turn(parts.ankleL, a.ankleL);
      turn(parts.ankleR, a.ankleR);
    },
  };
}
