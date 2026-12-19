/**
 * timeline-bar.ts — la barra de tiempo: el ciclo que se reproduce (día, semana,
 * mes o año), el reloj de 24 husos, «hoy» y el deslizador: las 24 h con el ciclo «Día», el año con los demás.
 * Reproducir va junto a la fecha.
 */

import { UNIX_DAYS_TO_EPOCH, toParts } from "../core/dates";
import { CYCLES, dateAtStep, dayWindow, daysPerSecond, yearWindow, type Cycle, type TimeWindow } from "../core/timeline";
import type { SimState } from "../sim/state";
import { button, node, bindLabel } from "./dom";
import type { I18n } from "./i18n";

const CYCLE_KEY = "earthsim:time-cycle";
const pad2 = (n: number) => String(n).padStart(2, "0");
const now = () => Date.now() / 86_400_000 - UNIX_DAYS_TO_EPOCH;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const CLOCK_SVG = icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
const RESET_SVG = icon('<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v5h5"/>');

function savedCycle(): Cycle {
  try {
    const v = localStorage.getItem(CYCLE_KEY);
    return v !== null && v in CYCLES ? (v as Cycle) : "day";
  } catch {
    return "day";
  }
}

export interface Timeline {
  box: HTMLElement;
  /** Se coloca junto a la fecha, fuera de la barra. */
  playButton: HTMLButtonElement;
  playing(): boolean;
  toggle(): void;
  refresh(): void;
}

export function createTimeline(state: SimState, i18n: I18n, onPlaybackChange: () => void): Timeline {
  const t = (key: string) => i18n.t(`web.${key}`);
  const box = node("div", "timeline");
  let cycle = savedCycle();
  let current: TimeWindow | null = null;
  let ticksKey = "";
  let running = false;

  const playButton = button();
  playButton.className = "play";
  bindLabel(i18n, playButton, null, "play_tip");

  const select = node("select", "cycle");
  const options = (Object.keys(CYCLES) as Cycle[]).map((value) => {
    const option = node("option");
    option.value = value;
    select.append(option);
    return option;
  });
  i18n.paint(() => {
    for (const option of options) option.textContent = t(`cycle_${option.value}`);
    select.setAttribute("aria-label", t("cycle"));
  });
  const paintPace = () => {
    select.value = cycle;
    select.title = t("cycle_tip").replace("%s", t(`cycle_${cycle}`)).replace("%s", String(CYCLES[cycle].seconds));
  };
  i18n.paint(paintPace);
  select.addEventListener("change", () => {
    cycle = select.value as Cycle;
    paintPace();
    refresh();
    try {
      localStorage.setItem(CYCLE_KEY, cycle);
    } catch {
      /* sin almacenamiento: solo dura la visita */
    }
  });

  const iconButton = (className: string, svg: string, key: string) => {
    const b = button();
    b.className = className;
    b.innerHTML = svg;
    i18n.paint(() => {
      b.title = t(`${key}_tip`);
      b.setAttribute("aria-label", t(key));
    });
    return b;
  };
  // Los 24 husos: no es parte del deslizador, sino una capa sobre el mapa.
  const clockButton = iconButton("clock-toggle", CLOCK_SVG, "clock_dial");
  clockButton.addEventListener("click", () => {
    state.ShowUtc = !state.ShowUtc;
    // A pie no hay esfera que mirar: queda puesta para cuando se salga.
    if (state.ShowUtc && !state.WalkMode) state.faceDial();
    else state.update();
  });
  const todayButton = iconButton("today", RESET_SVG, "today");

  const track = node("div", "time-track");
  const slider = node("input", "day-line");
  slider.type = "range";
  slider.min = "0";
  i18n.paint(() => slider.setAttribute("aria-label", t("timeline")));
  slider.addEventListener("input", () => {
    if (!current) return;
    state.DateTime = dateAtStep(current, state.DateTime, Number(slider.value));
    state.update();
  });
  const ruler = node("div", "ruler");
  ruler.setAttribute("aria-hidden", "true");
  const nowMark = node("span", "now-mark");
  i18n.paint(() => (nowMark.title = t("now")));
  const bubble = node("div", "time-bubble");
  bubble.hidden = true;
  bubble.setAttribute("aria-hidden", "true");
  track.append(slider, ruler, nowMark, bubble);
  box.append(select, clockButton, todayButton, track);

  const format = (options: Intl.DateTimeFormatOptions, days: number) => {
    const p = toParts(days);
    return new Intl.DateTimeFormat(i18n.language, { ...options, timeZone: "UTC" }).format(Date.UTC(p.year, p.month - 1, p.day));
  };
  const describe = (days: number) => {
    const p = toParts(days);
    const clock = `${pad2(p.hour)}:${pad2(p.minute)}`;
    return cycle === "day" ? clock : `${format({ day: "numeric", month: "short" }, days)} ${clock}`;
  };

  /** Fecha de un punto del recorrido, encima del puntero. */
  const showBubble = (clientX: number) => {
    if (!current) return;
    const r = slider.getBoundingClientRect();
    const fraction = Math.min(Math.max((clientX - r.left - 8) / Math.max(r.width - 16, 1), 0), 1);
    bubble.textContent = describe(dateAtStep(current, state.DateTime, Math.round(fraction * Number(slider.max))));
    bubble.style.left = `${8 + fraction * (r.width - 16)}px`;
    bubble.hidden = false;
  };
  slider.addEventListener("pointermove", (ev) => showBubble(ev.clientX));
  for (const type of ["pointerleave", "pointerup", "pointercancel"]) slider.addEventListener(type, () => (bubble.hidden = true));
  track.addEventListener(
    "wheel",
    (ev) => {
      if (!current) return;
      ev.preventDefault();
      // Aquí la rueda mueve el tiempo, no el zoom de la escena.
      ev.stopPropagation();
      state.advance(Math.sign(ev.deltaY) * current.step);
    },
    { passive: false },
  );

  const paintRuler = (v: TimeWindow) => {
    const key = `${cycle}|${v.start}|${i18n.language}`;
    if (key === ticksKey) return;
    ticksKey = key;
    // Nombres de mes del idioma vigente, sin tablas propias.
    const month = new Intl.DateTimeFormat(i18n.language, { month: "short", timeZone: "UTC" });
    let labelled = 0;
    ruler.replaceChildren(
      ...v.ticks.map((tick) => {
        // En el año el rótulo va en medio del mes, sin raya; en el día, sobre su hora.
        const e = node("span", tick.major ? "time-tick major" : "time-tick");
        if (!tick.major && tick.label) e.classList.add("caption-only");
        e.style.left = `${(tick.offset / v.duration) * 100}%`;
        if (tick.label) {
          // En estrecho solo caben los pares.
          if ((labelled += 1) % 2 === 0) e.classList.add("alt");
          const text = node("span");
          text.textContent = cycle === "day" ? tick.label : month.format(Date.UTC(2017, Number(tick.label) - 1, 1));
          e.append(text);
        }
        return e;
      }),
    );
  };

  const refresh = () => {
    clockButton.setAttribute("aria-pressed", String(state.ShowUtc));
    current = cycle === "day" ? dayWindow(state.DateTime) : yearWindow(state.DateTime, { month: (m) => String(m) });
    const stepCount = Math.round(current.duration / current.step);
    slider.max = String(stepCount - 1);
    const exact = (state.DateTime - current.start) / current.step;
    // En marcha el mando se mueve seguido; parado, de paso en paso.
    slider.step = running ? "any" : "1";
    slider.value = String(Math.min(running ? exact : Math.floor(exact + 1 / 2880), stepCount - 1));
    slider.setAttribute("aria-valuetext", describe(state.DateTime));
    paintRuler(current);
    const fraction = (now() - current.start) / current.duration;
    nowMark.hidden = fraction < 0 || fraction > 1;
    nowMark.style.left = `calc(8px + (100% - 16px) * ${fraction.toFixed(4)})`;
  };

  let frame = 0;
  let lastTick = 0;
  const paintPlay = () => {
    playButton.textContent = running ? "⏸" : "▶";
    playButton.setAttribute("aria-label", t(running ? "pause" : "play").replace(/^\S+\s/, ""));
    playButton.setAttribute("aria-pressed", String(running));
  };
  const tick = (time: number) => {
    if (!running) return;
    frame = requestAnimationFrame(tick);
    // Tras una pestaña dormida no se salta de golpe.
    const dt = Math.min((time - lastTick) / 1000, 0.5);
    lastTick = time;
    state.DateTime += daysPerSecond(cycle) * dt;
    state.update();
  };
  const play = (on: boolean) => {
    if (on === running) return;
    running = on;
    if (on) {
      lastTick = performance.now();
      frame = requestAnimationFrame(tick);
    } else cancelAnimationFrame(frame);
    paintPlay();
    refresh();
    onPlaybackChange();
  };
  const toggle = () => play(!running);
  playButton.addEventListener("click", toggle);
  // Volver a empezar: en pausa y en el momento actual.
  todayButton.addEventListener("click", () => {
    play(false);
    state.DateTime = now();
    state.update();
  });
  i18n.paint(paintPlay);

  return { box, playButton, playing: () => running, toggle, refresh };
}
