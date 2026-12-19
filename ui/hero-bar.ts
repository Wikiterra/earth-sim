/** hero-bar.ts — los poderes del héroe, a la vista mientras se explora a pie. */

import { FOCAL_FIRST_PERSON_MM } from "../core/horizon-view";
import { WALK_FOV } from "../core/walker";
import type { SimState } from "../sim/state";
import { bindLabel, button, node } from "./dom";
import type { I18n } from "./i18n";
import { icon } from "./icons";

export interface Powers {
  laser: boolean;
  telescope: boolean;
}

const TELESCOPE_MM = 800;

export function createHeroBar(root: HTMLElement, state: SimState, i18n: I18n, powers: Powers): void {
  const box = node("div", "hero-bar");
  const title = node("h3", "caption");
  bindLabel(i18n, title, "hero_name");

  const toggle = (key: "laser" | "telescope" | "binoculars" | "hero_eyes", code: string, onClick: () => void) => {
    const b = button();
    b.innerHTML = `${icon(key)}<span class="txt"></span><kbd>${code.slice(3)}</kbd>`;
    const text = b.querySelector(".txt")!;
    i18n.paint(() => {
      text.textContent = i18n.t(`web.${key}`);
      b.title = `${i18n.t(`web.${key}_tip`)} (${code.slice(3)})`;
    });
    b.addEventListener("click", onClick);
    // La tecla hace lo mismo que el botón; V ya la atiende la escena.
    if (code !== "KeyV") {
      window.addEventListener("keydown", (ev) => {
        if (ev.code !== code || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || !state.WalkMode) return;
        if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
        onClick();
      });
    }
    return b;
  };
  const view = (firstPerson: boolean, focal = FOCAL_FIRST_PERSON_MM) => {
    state.HorizonMode = firstPerson;
    state.FocalMm = focal;
    state.WalkFov = WALK_FOV;
    state.update();
  };
  const laser = toggle("laser", "KeyL", () => {
    powers.laser = !powers.laser;
    state.update();
  });
  const telescope = toggle("telescope", "KeyT", () => {
    powers.telescope = !powers.telescope;
    view(powers.telescope, powers.telescope ? TELESCOPE_MM : FOCAL_FIRST_PERSON_MM);
  });
  // Los prismáticos son los del mapa: aquí se ofrece el mismo interruptor.
  const lens = () => root.querySelector<HTMLButtonElement>(".binoculars-toggle");
  const binoculars = toggle("binoculars", "KeyB", () => {
    powers.telescope = false;
    lens()?.click();
  });
  const eyes = toggle("hero_eyes", "KeyV", () => {
    powers.telescope = false;
    view(!state.HorizonMode);
  });
  // En móvil vertical los tres van plegados tras este.
  const more = button();
  more.className = "hero-toggle";
  bindLabel(i18n, more, "powers");
  more.setAttribute("aria-expanded", "false");
  more.addEventListener("click", () => more.setAttribute("aria-expanded", String(box.classList.toggle("open"))));
  box.append(title, more, laser, binoculars, telescope, eyes);
  root.append(box);

  const refresh = () => {
    box.hidden = !state.WalkMode;
    if (!state.WalkMode) powers.laser = powers.telescope = false;
    // Al salir de la primera persona por otro lado, el telescopio se guarda.
    if (!state.HorizonMode) powers.telescope = false;
    laser.setAttribute("aria-pressed", String(powers.laser));
    binoculars.setAttribute("aria-pressed", lens()?.getAttribute("aria-pressed") ?? "false");
    telescope.setAttribute("aria-pressed", String(powers.telescope));
    eyes.setAttribute("aria-pressed", String(state.HorizonMode && !powers.telescope));
    more.setAttribute("aria-pressed", String(powers.laser || powers.telescope));
  };
  state.on(refresh);
  refresh();
}
