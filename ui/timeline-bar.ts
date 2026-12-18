/**
 * timeline-bar.ts — la barra de tiempo: reproducir, vista (hora, día, semana, mes
 * lunar o año), velocidad, «Hoy» y el deslizador con sus particiones.
 */

import { UNIX_DAYS_TO_EPOCH, toParts } from "../core/dates";
import { shiftWindow, dateAtStep, VIEWS, timeWindow, type Labels, type TimeWindow, type View } from "../core/timeline";
import type { SimState } from "../sim/state";
import { button, node, bindLabel, segmented } from "./dom";
import type { I18n } from "./i18n";

/** Velocidades de reproducción, en días por segundo. */
const SPEEDS = [
  { text: "speed_hour", days: 1 / 24 },
  { text: "speed_day", days: 1 },
  { text: "speed_year", days: 365 },
] as const;

const VIEW_KEY = "earthsim:time-view";

const pad2 = (n: number) => String(n).padStart(2, "0");

function savedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY) as View | null;
    return v !== null && VIEWS.includes(v) ? v : "day";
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

export function createTimeline(state: SimState, i18n: I18n, onPlaybackChange: () => void): Timeline {
  const t = (key: string) => i18n.t(`web.${key}`);
  const box = node("div", "timeline");
  let view = savedView();
  let current: TimeWindow | null = null;
  let ticksKey = "";

  const playButton = button();
  playButton.className = "play";
  bindLabel(i18n, playButton, null, "play_tip");

  const views = segmented(VIEWS, (v) => {
    view = v;
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* sin almacenamiento: solo dura la visita */
    }
    refresh();
  });
  views.box.classList.add("views");
  i18n.paint(() => views.box.setAttribute("aria-label", t("view")));
  for (const v of VIEWS) bindLabel(i18n, views.buttons[v], `view_${v}`, `view_${v}_tip`);

  const speed = node("select", "speed");
  for (const [i, v] of SPEEDS.entries()) {
    const option = node("option");
    option.value = String(i);
    bindLabel(i18n, option, v.text);
    speed.append(option);
  }
  i18n.paint(() => {
    speed.title = t("speed_tip");
    speed.setAttribute("aria-label", t("speed"));
  });

  const todayButton = button();
  todayButton.className = "today";
  bindLabel(i18n, todayButton, "today", "today_tip");
  todayButton.addEventListener("click", () => {
    state.DateTime = Date.now() / 86_400_000 - UNIX_DAYS_TO_EPOCH;
    state.update();
  });

  const previousButton = button("‹");
  const next = button("›");
  previousButton.className = next.className = "step";
  const move = (direction: 1 | -1) => {
    state.DateTime = shiftWindow(view, state.DateTime, direction);
    state.update();
  };
  previousButton.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));

  const track = node("div", "time-track");
  const timeline = node("input", "day-line");
  timeline.type = "range";
  timeline.min = "0";
  timeline.step = "1";
  i18n.paint(() => timeline.setAttribute("aria-label", t("timeline")));
  timeline.addEventListener("input", () => {
    if (!current) return;
    state.DateTime = dateAtStep(current, state.DateTime, Number(timeline.value));
    state.update();
  });
  const ruler = node("div", "ruler");
  ruler.setAttribute("aria-hidden", "true");
  track.append(timeline, ruler);
  const output = node("output", "time-of-day");

  const controlRow = node("div", "time-controls");
  controlRow.append(playButton, views.box, speed, todayButton);
  const sliderRow = node("div", "time-slider");
  sliderRow.append(previousButton, track, next, output);
  box.append(controlRow, sliderRow);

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

  const paintRuler = (v: TimeWindow) => {
    const key = `${view}|${v.start.toFixed(5)}|${i18n.language}`;
    if (key === ticksKey) return;
    ticksKey = key;
    ruler.replaceChildren(
      ...v.ticks.map((brand) => {
        const e = node("span", brand.major ? "time-tick major" : "time-tick");
        e.style.left = `${(brand.offset / v.duration) * 100}%`;
        // En las vistas de semana y año el rótulo va en medio del tramo, sin raya.
        if (!brand.major && brand.label) e.classList.add("caption-only");
        if (brand.label) {
          const text = node("span");
          text.textContent = brand.label;
          e.append(text);
        }
        return e;
      }),
    );
  };

  const readout = () => {
    const p = toParts(state.DateTime);
    const clockText = `${pad2(p.hour)}:${pad2(p.minute)}`;
    if (view === "hour" || view === "day") return clockText;
    const date = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", timeZone: "UTC" });
    const day = date.format(Date.UTC(p.year, p.month - 1, p.day));
    return view === "year" ? day : `${day} ${clockText}`;
  };

  const refresh = () => {
    views.markActive(view);
    current = timeWindow(view, state.DateTime, labels());
    const stepCount = Math.round(current.duration / current.step);
    timeline.max = String(stepCount - 1);
    timeline.value = String(Math.min(Math.floor((state.DateTime - current.start + 1 / 2880) / current.step), stepCount - 1));
    output.textContent = readout();
    timeline.setAttribute("aria-valuetext", output.textContent);
    previousButton.title = t(`prev_${view}`);
    previousButton.setAttribute("aria-label", previousButton.title);
    next.title = t(`next_${view}`);
    next.setAttribute("aria-label", next.title);
    paintRuler(current);
  };

  let timer: number | null = null;
  let lastTick = 0;
  const paintPlay = () => {
    const playing = timer !== null;
    playButton.textContent = playing ? "⏸" : "▶";
    playButton.setAttribute("aria-label", t(playing ? "pause" : "play").replace(/^\S+\s/, ""));
    playButton.setAttribute("aria-pressed", String(playing));
  };
  const toggle = () => {
    if (timer === null) {
      lastTick = performance.now();
      timer = window.setInterval(() => {
        const now = performance.now();
        const dt = Math.min((now - lastTick) / 1000, 0.5);
        lastTick = now;
        state.advance((SPEEDS[Number(speed.value)]?.days ?? 1 / 24) * dt);
      }, 100);
    } else {
      window.clearInterval(timer);
      timer = null;
    }
    paintPlay();
    onPlaybackChange();
  };
  playButton.addEventListener("click", toggle);
  i18n.paint(paintPlay);

  return { box, playing: () => timer !== null, toggle, refresh };
}
