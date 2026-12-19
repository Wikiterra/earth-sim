/** hero-bar.ts — los poderes del héroe, a la vista mientras se explora a pie. */

import { FOCAL_FIRST_PERSON_MM } from "../core/horizon-view";
import { WALK_FOV } from "../core/walker";
import type { SimState } from "../sim/state";
import { bindLabel, button, node } from "./dom";
import type { I18n } from "./i18n";

export interface Powers {
  laser: boolean;
  telescope: boolean;
}

const TELESCOPE_MM = 800;

export function createHeroBar(root: HTMLElement, state: SimState, i18n: I18n, powers: Powers): void {
  const box = node("div", "hero-bar");
  const title = node("h3", "caption");
  bindLabel(i18n, title, "hero_name");

  const toggle = (key: string, onClick: () => void) => {
    const b = button();
    bindLabel(i18n, b, key, `${key}_tip`);
    b.addEventListener("click", onClick);
    return b;
  };
  const view = (firstPerson: boolean, focal = FOCAL_FIRST_PERSON_MM) => {
    state.HorizonMode = firstPerson;
    state.FocalMm = focal;
    state.WalkFov = WALK_FOV;
    state.update();
  };
  const laser = toggle("laser", () => {
    powers.laser = !powers.laser;
    state.update();
  });
  const telescope = toggle("telescope", () => {
    powers.telescope = !powers.telescope;
    view(powers.telescope, powers.telescope ? TELESCOPE_MM : FOCAL_FIRST_PERSON_MM);
  });
  const eyes = toggle("hero_eyes", () => {
    powers.telescope = false;
    view(!state.HorizonMode);
  });
  // En móvil vertical los tres van plegados tras este.
  const more = button();
  more.className = "hero-toggle";
  bindLabel(i18n, more, "powers");
  more.setAttribute("aria-expanded", "false");
  more.addEventListener("click", () => more.setAttribute("aria-expanded", String(box.classList.toggle("open"))));
  box.append(title, more, laser, telescope, eyes);
  root.append(box);

  const refresh = () => {
    box.hidden = !state.WalkMode;
    if (!state.WalkMode) powers.laser = powers.telescope = false;
    // Al salir de la primera persona por otro lado, el telescopio se guarda.
    if (!state.HorizonMode) powers.telescope = false;
    laser.setAttribute("aria-pressed", String(powers.laser));
    telescope.setAttribute("aria-pressed", String(powers.telescope));
    eyes.setAttribute("aria-pressed", String(state.HorizonMode && !powers.telescope));
    more.setAttribute("aria-pressed", String(powers.laser || powers.telescope));
  };
  state.on(refresh);
  refresh();
}
