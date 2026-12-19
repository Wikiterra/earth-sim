/**
 * compare.ts — el mismo lugar y la misma hora en el globo y en el disco: hasta
 * dónde llega la vista, cuánto de un objetivo queda oculto y dónde está el Sol.
 */

import { straightSight } from "./flat-sight";
import { targetData } from "./horizon-view";
import { shapeView } from "./shape-horizon";

export interface CompareInput {
  lat: number;
  lng: number;
  heading: number;
  eyeHeight: number;
  k: number;
  /** Objetivo: distancia y altura, en metros. */
  distance: number;
  size: number;
  /** Sol visto (el del globo). */
  sun: { azimuth: number; elevation: number };
  /** Sol en el domo del disco. */
  celest: { lat: number; lng: number };
  rotation: number;
  domeSize: number;
  domeHeight: number;
}

export interface Side {
  horizon: number;
  hidden: number;
  sun: { azimuth: number; elevation: number };
}

export function compare(i: CompareInput): { globe: Side; disc: Side } {
  const at = { lat: i.lat, lng: i.lng, heading: i.heading };
  const side = (shape: "sphere" | "disc", sun: Side["sun"]): Side => {
    const view = shapeView({ ...at, shape }, i.eyeHeight, i.k);
    return { horizon: view.distance, hidden: targetData(i.distance, i.size, view).objHidden, sun };
  };
  return {
    globe: side("sphere", i.sun),
    disc: side("disc", straightSight(i.celest, i.rotation, i.lat, i.lng, i.domeSize, i.domeHeight)),
  };
}
