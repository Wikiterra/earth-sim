/**
 * carta.ts — panel de carta natal.
 *
 * Ocupa el mismo sitio que los demás paneles, entre la barra y el pie. Sin
 * carta: pestañas de precargadas, propias (en localStorage) y nueva. Con carta:
 * la rueda (SVG, con la geometría de la ficha de Godot), sus capas en 3D y
 * pestañas de posiciones, aspectos, balance y gematría. Abrir una carta lleva
 * la simulación a la fecha y el lugar del nacimiento.
 */

import type { Chart } from "../core/natal";
import type { Cipher } from "../core/gematria";
import { allValues } from "../core/gematria";
import type { SimState } from "../sim/state";
import { button, panelHeader, node, segmented } from "./dom";
import { createSheet, type Leaf } from "./panels";
import { jdOfProfile, type Profile, type Preset, type ChartSession } from "../sim/chart-session";
import type { I18n } from "./i18n";

const GLYPH: Record<string, string> = {
  sun: "☉",
  moon: "☽",
  mercury: "☿",
  venus: "♀",
  mars: "♂",
  jupiter: "♃",
  saturn: "♄",
  uranus: "♅",
  neptune: "♆",
  pluto: "♇",
  chiron: "⚷",
  node: "☊",
  asc: "AC",
  mc: "MC",
};

const SIGN_GLYPH = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];
const SIGN_KEY = ["aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces"];
const ASPECT_GLYPH = { conj: "☌", opp: "☍", tri: "△", sq: "□", sext: "✶" } as const;
const ELEMENTS = ["fire", "earth", "air", "water"] as const;
const MODALITIES = ["cardinal", "fixed", "mutable"] as const;

const PROFILES_KEY = "earthsim:profiles";

export interface PanelOptions {
  state: SimState;
  session: ChartSession;
  presets: Preset[];
  ciphers: Cipher[];
  i18n: I18n;
  /** Avisa al abrir o cerrar, también con Esc. */
  onToggle?: () => void;
}

export interface ChartPanel extends Leaf {
  /** Nombre de la carta abierta, para la lectura del HUD. */
  label(): string;
}

const LIST_TABS = ["presets", "mine", "new"] as const;
type ListTab = (typeof LIST_TABS)[number];
const CHART_TABS = ["positions", "aspects", "balance", "gematria"] as const;
type ChartTab = (typeof CHART_TABS)[number];

const CHART_LAYER_TOGGLES = [
  ["ShowPlanets", "chart_layer_planets"],
  ["ShowZodiac", "chart_layer_zodiac"],
  ["ShowCatalogStars", "chart_layer_catalog"],
] as const;

const readProfiles = (): Profile[] => {
  try {
    return JSON.parse(localStorage.getItem(PROFILES_KEY) ?? "[]") as Profile[];
  } catch {
    return [];
  }
};
const saveProfiles = (profiles: Profile[]) => {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    /* sin almacenamiento: la carta se calcula igual */
  }
};

const degreesText = (l: number) => `${l.toFixed(1)}°`;

export function createChartPanel(root: HTMLElement, options: PanelOptions): ChartPanel {
  const { state, session, i18n } = options;
  const panel = node("aside", "chart-panel");
  i18n.paint(() => panel.setAttribute("aria-label", i18n.t("web.c_title")));
  root.append(panel);
  const t = (key: string) => i18n.t(`web.${key}`);

  let chart: Chart | null = null;
  let listTab: ListTab = "presets";
  let chartTab: ChartTab = "positions";
  let filterText = "";

  const sheet = createSheet(panel, (isOpen) => {
    if (isOpen) paint();
    options.onToggle?.();
  });

  /** Nombre del precargado en el idioma vigente; sin traducción, en inglés. */
  const presetName = (p: Preset) => {
    if (i18n.language === "es") return p.name_es || p.name_en;
    const key = `preset.${p.id}`;
    const translated = i18n.language === "de" ? i18n.t(key) : key;
    return translated === key ? p.name_en || p.name_es : translated;
  };

  const label = () => {
    const profile = readProfiles().find((p) => p.id === state.ChartProfileId);
    const preset = options.presets.find((p) => p.id === state.ChartProfileId);
    return profile?.name ?? (preset ? presetName(preset) : t("chart"));
  };

  const showChart = (next: Chart | null) => {
    if (!next) return;
    chart = next;
    paint();
    panel.scrollTop = 0;
  };

  const tabStrip = <T extends string>(ids: readonly T[], current: T, key: (id: T) => string, onPick: (id: T) => void) => {
    const group = segmented(ids, onPick);
    group.box.classList.add("tabs");
    for (const id of ids) group.buttons[id].textContent = i18n.t(key(id));
    group.markActive(current);
    return group.box;
  };

  const presetList = () => {
    const search = node("input");
    search.type = "search";
    search.value = filterText;
    search.placeholder = t("c_search");
    search.setAttribute("aria-label", t("c_search_label"));

    const list = node("ul", "chart-list");
    const paintRows = () => {
      const needle = filterText.toLowerCase();
      list.replaceChildren();
      for (const p of options.presets) {
        const who = presetName(p);
        if (needle && !`${who} ${p.date_text} ${p.place}`.toLowerCase().includes(needle)) continue;
        const b = button();
        const title = node("strong");
        title.textContent = who;
        const data = node("span");
        data.textContent = `${p.date_text} · ${p.place}`;
        const reliabilityBadge = node("em");
        reliabilityBadge.textContent = p.reliability;
        reliabilityBadge.title = `${t("c_reliability")}: ${i18n.t(`chart_rel_${p.reliability}`)}`;
        b.append(title, data, reliabilityBadge);
        b.addEventListener("click", () => showChart(session.openPreset(p.id)));
        const li = node("li");
        li.append(b);
        list.append(li);
      }
      if (list.children.length === 0) {
        const empty = node("li", "empty");
        empty.textContent = t("c_no_results");
        list.append(empty);
      }
    };
    search.addEventListener("input", () => {
      filterText = search.value;
      paintRows();
    });
    paintRows();
    return [search, list];
  };

  const profileList = () => {
    const profiles = node("div", "profiles");
    const saved = readProfiles();
    if (saved.length === 0) {
      const empty = node("p", "empty");
      empty.textContent = t("c_no_profiles");
      profiles.append(empty);
    }
    for (const profile of saved) {
      const b = button(profile.name);
      b.addEventListener("click", async () => {
        b.disabled = true;
        const next = await session.openProfile(profile);
        b.disabled = false;
        showChart(next);
      });
      profiles.append(b);
    }
    return [profiles];
  };

  const profileForm = () => {
    const form = node("form", "chart-form");
    form.innerHTML = `
      <label>${t("c_name")} <input name="name" required maxlength="40" autocomplete="off" /></label>
      <div class="row">
        <label>${t("c_date")} <input name="date" type="date" required /></label>
        <label>${t("c_time")} <input name="hour" type="time" value="12:00" /></label>
      </div>
      <div class="row">
        <label>${t("c_offset")} <input name="tz" type="number" step="0.5" value="0" /></label>
        <label class="check"><input name="sinHora" type="checkbox" /> ${t("c_no_time")}</label>
      </div>
      <div class="row">
        <label>${t("c_lat")} <input name="lat" type="number" step="0.0001" value="0" required /></label>
        <label>${t("c_lon")} <input name="lng" type="number" step="0.0001" value="0" required /></label>
      </div>
      <button type="submit" class="primary">${t("c_submit")}</button>
      <p class="calc-state" hidden>${t("c_loading")}</p>
    `;
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const data = new FormData(form);
      const date = String(data.get("date") ?? "");
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
      if (!m) return;
      const timeText = String(data.get("hour") ?? "12:00");
      const [hh, mm] = timeText.split(":").map(Number);
      const profile: Profile = {
        id: `perfil-${Date.now()}`,
        name: String(data.get("name") ?? t("c_unnamed")),
        year: Number(m[1]),
        month: Number(m[2]),
        day: Number(m[3]),
        hour: hh ?? 12,
        minute: mm ?? 0,
        utc_offset_h: Number(data.get("tz") ?? 0),
        lat: Number(data.get("lat") ?? 0),
        lon: Number(data.get("lng") ?? 0),
        time_unknown: data.get("sinHora") !== null,
      };
      const notice = form.querySelector<HTMLParagraphElement>(".calc-state");
      if (notice) notice.hidden = false;
      void session.openProfile(profile).then((result) => {
        if (notice) notice.hidden = true;
        if (!result) return;
        saveProfiles([...readProfiles().filter((p) => p.name !== profile.name), profile]);
        showChart(result);
      });
    });
    return [form];
  };

  const paintList = () => {
    const { head, heading } = panelHeader(staticI18n, null, () => sheet.close());
    heading.textContent = t("c_title");
    const content = node("div", "chart-content");
    const views = { presets: presetList, mine: profileList, new: profileForm };
    content.append(...views[listTab]());
    panel.replaceChildren(
      head,
      tabStrip(LIST_TABS, listTab, (id) => `web.c_tab_${id}`, (id) => {
        listTab = id;
        paint();
      }),
      content,
    );
  };

  const paintChart = (current: Chart) => {
    const { head, heading } = panelHeader(staticI18n, null, () => sheet.close());
    heading.textContent = label();
    const profile = readProfiles().find((p) => p.id === state.ChartProfileId);
    const preset = options.presets.find((p) => p.id === state.ChartProfileId);

    const summary = node("p", "chart-summary");
    summary.textContent = preset
      ? `${preset.date_text} · ${preset.place}`
      : profile
        ? `${profile.year}-${profile.month}-${profile.day} · ${profile.lat}°, ${profile.lon}°`
        : "";

    const actions = node("div", "actions");
    const back = button(t("c_other"));
    back.addEventListener("click", () => {
      chart = null;
      paint();
    });
    const leave = button(t("c_exit"));
    leave.className = "primary";
    leave.addEventListener("click", () => {
      chart = null;
      session.leave();
      sheet.close();
    });
    actions.append(back, leave);

    // Las capas 3D de la carta son de la vista orbital.
    const layerBar = node("div", "chart-layers");
    layerBar.setAttribute("role", "group");
    layerBar.setAttribute("aria-label", t("c_layers"));
    for (const [key, text] of CHART_LAYER_TOGGLES) {
      const b = button(t(text));
      b.setAttribute("aria-pressed", String(state[key]));
      b.addEventListener("click", () => {
        state[key] = !state[key];
        b.setAttribute("aria-pressed", String(state[key]));
        state.update();
      });
      layerBar.append(b);
    }
    layerBar.hidden = state.WalkMode;

    const wheelBox = node("div");
    wheelBox.innerHTML = wheel(current, i18n);
    for (const timeline of wheelBox.querySelectorAll<SVGLineElement>(".aspect")) {
      // Arco del aspecto bajo el puntero en la rueda (capa 3D chart_aspect).
      const a = timeline.dataset.a ?? "";
      const b = timeline.dataset.b ?? "";
      const kind = timeline.dataset.kind ?? "";
      timeline.addEventListener("pointerenter", () => {
        state.chartHover = { a, b, kind };
        state.update();
      });
      timeline.addEventListener("pointerleave", () => {
        if (state.chartHover?.a === a && state.chartHover?.b === b) {
          state.chartHover = null;
          state.update();
        }
      });
    }

    // La gematría solo tiene sentido con un nombre propio.
    const ids = CHART_TABS.filter((id) => id !== "gematria" || profile);
    if (!ids.includes(chartTab)) chartTab = "positions";
    const content = node("div", "chart-content");
    if (chartTab === "gematria" && profile) content.append(gematriaSection(profile.name, options.ciphers, i18n));
    else if (chartTab === "aspects") content.innerHTML = aspectsTable(current, i18n);
    else if (chartTab === "balance") content.innerHTML = balanceGrid(current, i18n);
    else content.innerHTML = bodiesTable(current, i18n);

    panel.replaceChildren(
      head,
      summary,
      actions,
      layerBar,
      wheelBox,
      tabStrip(ids, chartTab, (id) => `web.c_${id}`, (id) => {
        chartTab = id;
        const scrolled = panel.scrollTop;
        paint();
        panel.scrollTop = scrolled;
      }),
      content,
    );
  };

  const staticI18n = withoutRegistration(i18n);
  const paint = () => (chart ? paintChart(chart) : paintList());

  // Solo se repinta al entrar o salir del modo Carta o de Explorar: así no se
  // pierde lo que se esté tecleando.
  let mode = "";
  state.on(() => {
    const updated = `${state.ChartMode}|${state.WalkMode}`;
    if (updated === mode) return;
    mode = updated;
    // Cambiar la fecha a mano saca del modo Carta.
    if (!state.ChartMode) chart = null;
    if (sheet.isOpen()) paint();
  });

  // Al cambiar de idioma se repinta lo que se esté viendo.
  i18n.paint(paint);
  return { ...sheet, label };
}

/**
 * El panel se rehace entero cada vez: sus piezas efímeras no deben quedarse
 * apuntadas para repintarse.
 */
function withoutRegistration(i18n: I18n): I18n {
  return {
    get language() {
      return i18n.language;
    },
    t: (key) => i18n.t(key),
    setLanguage: (language) => i18n.setLanguage(language),
    paint: (fn) => fn(),
    repaint: () => i18n.repaint(),
  };
}

/* ------------------------------ piezas SVG ------------------------------- */

function pointAt(angle: number, radius: number, middle = 160): [number, number] {
  // 0° de la carta (Aries) a la izquierda, sentido antihorario como en la rueda.
  const a = ((180 - angle) * Math.PI) / 180;
  return [middle + radius * Math.cos(a), middle - radius * Math.sin(a)];
}

function wheel(chart: Chart, i18n: I18n): string {
  const R = 148;
  const signParts: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const [x1, y1] = pointAt(i * 30, R);
    const [x2, y2] = pointAt(i * 30, R - 18);
    const [gx, gy] = pointAt(i * 30 + 15, R - 9);
    signParts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="line" />`);
    signParts.push(`<text x="${gx}" y="${gy}" class="sign">${SIGN_GLYPH[i]}</text>`);
  }
  const cusplines = chart.cusps
    .map((c, i) => {
      const [x1, y1] = pointAt(c, R - 18);
      const [x2, y2] = pointAt(c, 52);
      const [tx, ty] = pointAt(c, R - 32);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${i % 3 === 0 ? "cusp strong" : "cusp"}"/><text x="${tx}" y="${ty}" class="number">${i + 1}</text>`;
    })
    .join("");
  const bodies = Object.entries(chart.bodies)
    .map(([id, b]) => {
      const [x, y] = pointAt(b.lon, 78);
      return `<text x="${x}" y="${y}" class="glyph ${id === "sun" ? "sun" : id === "moon" ? "moon" : ""}">${GLYPH[id] ?? id}</text>`;
    })
    .join("");
  const ticks = [chart.asc, chart.mc]
    .filter((v): v is number => v !== null)
    .map((v, i) => {
      const [x1, y1] = pointAt(v, R);
      const [x2, y2] = pointAt(v, R - 30);
      const [tx, ty] = pointAt(v, R + 12);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="axis"/><text x="${tx}" y="${ty}" class="axis-label">${i === 0 ? "AC" : "MC"}</text>`;
    })
    .join("");
  const aspectList = chart.aspects
    .map((a) => {
      const A = chart.bodies[a.a];
      const B = chart.bodies[a.b];
      if (!A || !B) return "";
      const [x1, y1] = pointAt(A.lon, 92);
      const [x2, y2] = pointAt(B.lon, 92);
      const className = a.kind === "tri" || a.kind === "sext" ? "harmonious" : a.kind === "conj" ? "conjunction" : "tense";
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="aspect ${className}" data-a="${a.a}" data-b="${a.b}" data-kind="${a.kind}"/>`;
    })
    .join("");

  return `<svg viewBox="-10 -10 340 340" class="wheel" role="img" aria-label="${i18n.t("web.c_wheel")}">
    <circle cx="160" cy="160" r="${R}" class="disc"/><circle cx="160" cy="160" r="${R}" class="ring"/><circle cx="160" cy="160" r="${R - 18}" class="ring"/>
    ${signParts.join("")}${cusplines}${aspectList}${bodies}${ticks}
  </svg>`;
}

function bodiesTable(chart: Chart, i18n: I18n): string {
  const rows = Object.entries(chart.bodies)
    .map(([id, b]) => {
      const sign = SIGN_GLYPH[b.sign] ?? "";
      return `<tr><th scope="row"><span class="glyph-inline">${GLYPH[id] ?? id}</span> ${i18n.t(`chart_body_${id}`)}</th>
        <td>${degreesText(b.deg_in_sign)} <span class="sign-inline" title="${i18n.t(`chart_sign_${SIGN_KEY[b.sign]}`)}">${sign}</span></td>
        <td>${b.house || "—"}</td><td>${b.retrograde ? "℞" : ""}</td></tr>`;
    })
    .join("");
  return `<section><table class="chart-table"><thead><tr><th scope="col">${i18n.t("web.c_body")}</th><th scope="col">${i18n.t("web.c_position")}</th><th scope="col">${i18n.t("web.c_house")}</th><th scope="col"></th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function aspectsTable(chart: Chart, i18n: I18n): string {
  if (chart.aspects.length === 0) return `<section><p class="empty">${i18n.t("web.c_no_aspects")}</p></section>`;
  const rows = chart.aspects
    .map(
      (a) =>
        `<li><span class="glyph-inline">${GLYPH[a.a] ?? a.a}</span> ${ASPECT_GLYPH[a.kind as keyof typeof ASPECT_GLYPH] ?? a.kind} <span class="glyph-inline">${GLYPH[a.b] ?? a.b}</span> <span class="orbs">${a.orb.toFixed(1)}°</span></li>`,
    )
    .join("");
  return `<section><p class="empty">${i18n.t("chart_aspect_hint")}</p><ul class="aspect-list">${rows}</ul></section>`;
}

function balanceGrid(chart: Chart, i18n: I18n): string {
  const cells: string[] = [];
  for (const el of ELEMENTS) {
    for (const mo of MODALITIES) {
      const list = chart.elements[el]?.[mo] ?? [];
      cells.push(`<div class="cell"><span>${i18n.t(`chart_el_${el}`)} · ${i18n.t(`chart_mod_${mo}`)}</span><b>${list.length}</b></div>`);
    }
  }
  return `<section><div class="balance">${cells.join("")}</div></section>`;
}

function gematriaSection(label: string, ciphers: Cipher[], i18n: I18n): HTMLElement {
  const section = document.createElement("section");
  const values = allValues(label, ciphers);
  section.innerHTML = `<h3></h3><div class="balance">${values
    .map((v) => `<div class="cell"><span>${v.name}</span><b>${v.total}</b></div>`)
    .join("")}</div>`;
  // El nombre lo escribe el usuario: como texto, nunca como HTML.
  section.querySelector("h3")!.textContent = `${i18n.t("web.c_gematria")} «${label}»`;
  return section;
}

export { jdOfProfile };
