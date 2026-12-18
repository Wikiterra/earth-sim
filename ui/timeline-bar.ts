/**
 * timeline-bar.ts — la barra de tiempo: a la vista, reproducir, vista (hora,
 * día, semana, mes lunar o año), velocidad y deslizador; tras «⋯», retroceder,
 * bucle y «Hoy».
 */

import { UNIX_DAYS_TO_EPOCH, toParts } from "../core/dates";
import {
  DEFAULT_SPEED,
  SPEEDS,
  VIEWS,
  dateAtStep,
  shiftWindow,
  timeWindow,
  wrapInWindow,
  type Labels,
  type TimeWindow,
  type View,
} from "../core/timeline";
import type { SimState } from "../sim/state";
import { button, node, bindLabel, segmented } from "./dom";
import type { I18n } from "./i18n";

const VIEW_KEY = "earthsim:time-view";
const HOLD_DELAY_MS = 400;
const HOLD_EVERY_MS = 120;

/** La hora suelta no aporta nada sobre el día: no se ofrece. */
const SHOWN: readonly View[] = VIEWS.filter((v) => v !== "hour");
const pad2 = (n: number) => String(n).padStart(2, "0");
const now = () => Date.now() / 86_400_000 - UNIX_DAYS_TO_EPOCH;

function savedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY) as View | null;
    return v !== null && SHOWN.includes(v) ? v : "day";
  } catch {
    return "day";
  }
}

export interface Timeline {
  box: HTMLElement;
  playing(): boolean;
  toggle(): void;
  refresh(): void;
}

export function createTimeline(state: SimState, i18n: I18n, onPlaybackChange: () => void, onEditDate: () => void): Timeline {
  const t = (key: string) => i18n.t(`web.${key}`);
  const box = node("div", "timeline");
  let view = savedView();
  let current: TimeWindow | null = null;
  let ticksKey = "";
  let speedIndex = DEFAULT_SPEED[view];
  /** 1 hacia delante, −1 hacia atrás, 0 en pausa. */
  let direction: 1 | 0 | -1 = 0;
  let loop = false;

  const iconButton = (className: string, icon: string, key: string, help: string) => {
    const b = button(icon);
    b.className = className;
    i18n.paint(() => {
      b.title = t(help);
      b.setAttribute("aria-label", t(key));
    });
    return b;
  };
  const rewindButton = iconButton("transport", "«", "rewind", "rewind_tip");
  const playButton = button();
  playButton.className = "play";
  bindLabel(i18n, playButton, null, "play_tip");

  const speed = node("select", "speed");
  for (const [i, v] of SPEEDS.entries()) {
    const option = node("option");
    option.value = String(i);
    bindLabel(i18n, option, v.key);
    speed.append(option);
  }
  i18n.paint(() => {
    speed.title = t("speed_tip");
    speed.setAttribute("aria-label", t("speed"));
  });
  const setSpeed = (i: number) => {
    speedIndex = Math.min(Math.max(i, 0), SPEEDS.length - 1);
    speed.value = String(speedIndex);
  };
  setSpeed(speedIndex);
  speed.addEventListener("change", () => setSpeed(Number(speed.value)));

  const views = segmented(SHOWN, (v) => {
    view = v;
    setSpeed(DEFAULT_SPEED[v]);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* sin almacenamiento: solo dura la visita */
    }
    refresh();
  });
  views.box.classList.add("views");
  i18n.paint(() => views.box.setAttribute("aria-label", t("view")));
  for (const v of SHOWN) bindLabel(i18n, views.buttons[v], `view_${v}`, `view_${v}_tip`);
  // Los 24 husos: no es un tramo del deslizador, sino una capa sobre el mapa.
  const utcButton = button("UTC");
  utcButton.className = "utc";
  i18n.paint(() => (utcButton.title = t("utc_tip")));
  utcButton.addEventListener("click", () => {
    state.ShowUtc = !state.ShowUtc;
    if (state.ShowUtc) state.faceGreenwich();
    else state.update();
  });
  views.box.append(utcButton);

  const loopButton = iconButton("loop", "↻", "loop", "loop_tip");
  loopButton.setAttribute("aria-pressed", "false");
  loopButton.addEventListener("click", () => {
    loop = !loop;
    loopButton.setAttribute("aria-pressed", String(loop));
  });

  const todayButton = button();
  todayButton.className = "today";
  bindLabel(i18n, todayButton, "today", "today_tip");
  todayButton.addEventListener("click", () => {
    state.DateTime = now();
    state.update();
  });

  // Lo que se usa poco; en estrecho, también la vista y la velocidad.
  const moreButton = iconButton("time-more", "⋯", "time_more", "time_more");
  moreButton.setAttribute("aria-expanded", "false");
  moreButton.addEventListener("click", () => {
    moreButton.setAttribute("aria-expanded", String(box.classList.toggle("expanded")));
  });

  /** ‹ › : un toque mueve una ventana; mantener pulsado, repite. */
  const stepButton = (icon: string, sign: 1 | -1) => {
    const b = button(icon);
    b.className = "step";
    const move = () => {
      state.DateTime = shiftWindow(view, state.DateTime, sign);
      state.update();
    };
    let delay = 0;
    let repeat = 0;
    const stop = () => {
      window.clearTimeout(delay);
      window.clearInterval(repeat);
    };
    b.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      move();
      delay = window.setTimeout(() => (repeat = window.setInterval(move, HOLD_EVERY_MS)), HOLD_DELAY_MS);
    });
    for (const type of ["pointerup", "pointerleave", "pointercancel", "blur"]) b.addEventListener(type, stop);
    // El clic del puntero ya se atendió al pulsar; el del teclado no tiene `detail`.
    b.addEventListener("click", (ev) => {
      if (ev.detail === 0) move();
    });
    return b;
  };
  const previousButton = stepButton("‹", -1);
  const next = stepButton("›", 1);

  const track = node("div", "time-track");
  const slider = node("input", "day-line");
  slider.type = "range";
  slider.min = "0";
  slider.step = "1";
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

  /** Fecha y hora de un punto del recorrido, encima del puntero. */
  const showBubble = (clientX: number) => {
    if (!current) return;
    const r = slider.getBoundingClientRect();
    const fraction = Math.min(Math.max((clientX - r.left - 8) / Math.max(r.width - 16, 1), 0), 1);
    const step = Math.round(fraction * Number(slider.max));
    bubble.textContent = describe(dateAtStep(current, state.DateTime, step), true);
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

  const output = button();
  output.className = "time-of-day";
  i18n.paint(() => (output.title = t("edit_date")));
  output.addEventListener("click", onEditDate);

  const extras = node("div", "time-extras");
  extras.append(rewindButton, loopButton, todayButton);
  const sliderRow = node("div", "time-slider");
  sliderRow.append(previousButton, track, next, output);
  box.append(playButton, views.box, speed, sliderRow, moreButton, extras);

  /** Nombres de meses y días del idioma vigente, sin tablas propias. */
  const labels = (): Labels => {
    const month = new Intl.DateTimeFormat(i18n.language, { month: "short", timeZone: "UTC" });
    const day = new Intl.DateTimeFormat(i18n.language, { weekday: "short", timeZone: "UTC" });
    return {
      month: (m) => month.format(Date.UTC(2017, m - 1, 1)),
      // El 2.1.2017 fue lunes.
      weekday: (d) => day.format(Date.UTC(2017, 0, 2 + d)),
    };
  };

  const describe = (days: number, full = false) => {
    const p = toParts(days);
    const clockText = `${pad2(p.hour)}:${pad2(p.minute)}`;
    if (!full && (view === "hour" || view === "day")) return clockText;
    const date = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", timeZone: "UTC" });
    const day = date.format(Date.UTC(p.year, p.month - 1, p.day));
    return !full && view === "year" ? day : `${day} ${clockText}`;
  };

  const paintRuler = (v: TimeWindow) => {
    const key = `${view}|${v.start.toFixed(5)}|${i18n.language}`;
    if (key === ticksKey) return;
    ticksKey = key;
    ruler.replaceChildren(
      ...v.ticks.map((tick) => {
        const e = node("span", tick.major ? "time-tick major" : "time-tick");
        e.style.left = `${(tick.offset / v.duration) * 100}%`;
        // En las vistas de semana y año el rótulo va en medio del tramo, sin raya.
        if (!tick.major && tick.label) e.classList.add("caption-only");
        if (tick.label) {
          const text = node("span");
          text.textContent = tick.label;
          e.append(text);
        }
        return e;
      }),
    );
  };

  const refresh = () => {
    views.markActive(view);
    utcButton.setAttribute("aria-pressed", String(state.ShowUtc));
    current = timeWindow(view, state.DateTime, labels());
    const stepCount = Math.round(current.duration / current.step);
    slider.max = String(stepCount - 1);
    const exact = (state.DateTime - current.start) / current.step;
    // En marcha el mando se mueve seguido; parado, de paso en paso.
    slider.step = direction === 0 ? "1" : "any";
    slider.value = String(Math.min(direction === 0 ? Math.floor(exact + 1 / 2880 / current.step) : exact, stepCount - 1));
    output.textContent = describe(state.DateTime);
    slider.setAttribute("aria-valuetext", output.textContent);
    previousButton.title = t(`prev_${view}`);
    previousButton.setAttribute("aria-label", previousButton.title);
    next.title = t(`next_${view}`);
    next.setAttribute("aria-label", next.title);
    paintRuler(current);
    const fraction = (now() - current.start) / current.duration;
    nowMark.hidden = fraction < 0 || fraction > 1;
    nowMark.style.left = `calc(8px + (100% - 16px) * ${fraction.toFixed(4)})`;
  };

  let frame = 0;
  let lastTick = 0;
  const paintPlay = () => {
    const playing = direction !== 0;
    playButton.textContent = playing ? "⏸" : "▶";
    playButton.setAttribute("aria-label", t(playing ? "pause" : "play").replace(/^\S+\s/, ""));
    playButton.setAttribute("aria-pressed", String(playing));
    rewindButton.setAttribute("aria-pressed", String(direction === -1));
  };
  const tick = (time: number) => {
    if (direction === 0) return;
    frame = requestAnimationFrame(tick);
    // Tras una pestaña dormida no se salta de golpe.
    const dt = Math.min((time - lastTick) / 1000, 0.5);
    lastTick = time;
    const days = state.DateTime + direction * SPEEDS[speedIndex]!.days * dt;
    state.DateTime = loop && current ? wrapInWindow(current, days) : days;
    state.update();
  };
  const play = (to: 1 | 0 | -1) => {
    const was = direction;
    direction = to;
    if (was === 0 && to !== 0) {
      lastTick = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (to === 0) cancelAnimationFrame(frame);
    paintPlay();
    refresh();
    if ((was === 0) !== (to === 0)) onPlaybackChange();
  };
  const toggle = () => play(direction === 0 ? 1 : 0);
  playButton.addEventListener("click", toggle);
  rewindButton.addEventListener("click", () => play(direction === -1 ? 0 : -1));
  i18n.paint(paintPlay);

  return { box, playing: () => direction !== 0, toggle, refresh };
}
