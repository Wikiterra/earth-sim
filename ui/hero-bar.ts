/**
 * hero-bar.ts — poderes del héroe (láser, prismáticos, telescopio, sus ojos).
 *
 * En escritorio son atajos de teclado estilo videojuego: icono + tecla, sin
 * botones estándar ni rótulos (L, B, T, V). En móvil son botones de solo icono
 * (sin texto), porque no hay teclado físico. El aumento ya no está en el panel
 * del horizonte: se controla con la rueda del ratón o los botones de zoom.
 */

import { FOCAL_BINOCULARS_MM, FOCAL_FIRST_PERSON_MM, FOCAL_FRAME_MM } from "../core/horizon-view";
import { horizonAt } from "../core/atmosphere";
import { WALK_FOV } from "../core/walker";
import type { SimState } from "../sim/state";
import { button, node } from "./dom";
import type { I18n } from "./i18n";
import { icon } from "./icons";

export interface Powers {
  laser: boolean;
  telescope: boolean;
}

const TELESCOPE_MM = 800;

export function createHeroBar(root: HTMLElement, state: SimState, i18n: I18n, powers: Powers): void {
  const box = node("div", "hero-bar");

  const ability = (
    key: "laser" | "telescope" | "binoculars" | "hero_eyes",
    code: string,
    labelKey: string,
    tipKey: string,
    onClick: () => void,
  ) => {
    const b = button();
    b.className = `ability ability-${key}`;
    b.innerHTML = `${icon(key)}<kbd>${code.slice(3)}</kbd>`;
    i18n.paint(() => {
      b.title = `${i18n.t(`web.${tipKey}`)} (${code.slice(3)})`;
      b.setAttribute("aria-label", i18n.t(`web.${labelKey}`));
    });
    b.addEventListener("click", onClick);
    // La tecla hace lo mismo que el botón; en táctil se toca el icono. La V la
    // atiende la escena (tercera/primera persona), para no conmutarla dos veces.
    if (code !== "KeyV") window.addEventListener("keydown", (ev) => {
      if (ev.code !== code || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || !state.WalkMode) return;
      if (
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLSelectElement ||
        ev.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      onClick();
    });
    box.append(b);
    return b;
  };

  const view = (firstPerson: boolean, focal = FOCAL_FIRST_PERSON_MM) => {
    state.HorizonMode = firstPerson;
    state.FocalMm = focal;
    state.WalkFov = WALK_FOV;
    state.update();
  };

  const laser = ability("laser", "KeyL", "laser", "laser_tip", () => {
    powers.laser = !powers.laser;
    state.update();
  });

  const binoculars = ability("binoculars", "KeyB", "binoculars", "binoculars_tip", () => {
    powers.telescope = false;
    if (state.HorizonMode && state.FocalMm >= FOCAL_FRAME_MM) {
      // Volver a la tercera persona desde los prismáticos.
      state.HorizonMode = false;
      state.WalkFov = WALK_FOV;
      state.WalkPitch = 0;
    } else {
      // Desde el mapa se entra a pie en el sitio del observador; la mirada va
      // a la caída del horizonte (en los planos, a la altura del ojo).
      if (!state.WalkMode) state.explore();
      state.HorizonMode = true;
      state.FocalMm = FOCAL_BINOCULARS_MM;
      state.WalkPitch =
        state.WorldShape === "sphere"
          ? (-horizonAt(state.WalkAltitude, state.Refraction, state.Pressure, state.Temperature).refracted * Math.PI) / 180
          : 0;
    }
    state.update();
  });

  const telescope = ability("telescope", "KeyT", "telescope", "telescope_tip", () => {
    powers.telescope = !powers.telescope;
    view(powers.telescope, powers.telescope ? TELESCOPE_MM : FOCAL_FIRST_PERSON_MM);
  });

  const eyes = ability("hero_eyes", "KeyV", "hero_eyes", "hero_eyes_tip", () => {
    powers.telescope = false;
    view(!state.HorizonMode);
  });

  root.append(box);

  const refresh = () => {
    box.hidden = !state.WalkMode;
    if (!state.WalkMode) powers.laser = powers.telescope = false;
    // Al salir de la primera persona por otro lado, el telescopio se guarda.
    if (!state.HorizonMode) powers.telescope = false;
    laser.setAttribute("aria-pressed", String(powers.laser));
    binoculars.setAttribute("aria-pressed", String(state.HorizonMode && !powers.telescope && state.FocalMm >= FOCAL_FRAME_MM));
    telescope.setAttribute("aria-pressed", String(powers.telescope));
    eyes.setAttribute("aria-pressed", String(state.HorizonMode && !powers.telescope && state.FocalMm < FOCAL_FRAME_MM));
  };
  state.on(refresh);
  refresh();
}
