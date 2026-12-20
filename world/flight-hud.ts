/** flight-hud.ts — velocidad en pantalla al volar y el velo blanco de las nubes. */

import { soundSpeed } from "../core/flight";

export interface FlightHud {
  /** Velocidad (m/s) a esa altura; 0 lo esconde. */
  show(speed: number, altitude: number): void;
  veil(amount: number): void;
  remove(): void;
}

export function createFlightHud(container: HTMLElement): FlightHud {
  const veil = document.createElement("div");
  veil.className = "cloud-veil";
  const readout = document.createElement("div");
  readout.className = "flight-readout";
  readout.hidden = true;
  veil.setAttribute("aria-hidden", "true");
  container.append(veil, readout);
  let shown = "";
  let fog = 0;
  return {
    show(speed, altitude) {
      const text = speed < 1 ? "" : `${Math.round(speed * 3.6)} km/h · Mach ${(speed / soundSpeed(altitude)).toFixed(2)}`;
      if (text === shown) return;
      shown = text;
      readout.textContent = text;
      readout.hidden = !text;
    },
    veil(amount) {
      const next = Math.round(amount * 20) / 20;
      if (next === fog) return;
      fog = next;
      veil.style.opacity = String(next * 0.8);
    },
    remove() {
      veil.remove();
      readout.remove();
    },
  };
}
