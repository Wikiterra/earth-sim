/**
 * minimap.ts — a pie, el trozo de mapa alrededor con la posición y el rumbo.
 * Tocarlo lleva al personaje allí.
 */

import type { SimState } from "../sim/state";
import { mapImage } from "../world/sky";
import { button } from "./dom";
import type { I18n } from "./i18n";

const SIZE = 160;
/** Grados de latitud (y longitud) que abarca el recuadro. */
const SPAN_DEG = 12;

export function createMinimap(root: HTMLElement, state: SimState, i18n: I18n): void {
  const box = button();
  box.className = "minimap";
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  box.append(canvas);
  root.append(box);
  i18n.paint(() => {
    box.title = i18n.t("web.minimap_tip");
    box.setAttribute("aria-label", box.title);
  });

  box.addEventListener("click", (ev) => {
    if (ev.detail === 0) return;
    const r = canvas.getBoundingClientRect();
    state.ObserverLat -= ((ev.clientY - r.top) / r.height - 0.5) * SPAN_DEG;
    state.ObserverLong += ((ev.clientX - r.left) / r.width - 0.5) * SPAN_DEG;
    state.update();
  });

  const paint = () => {
    box.hidden = !state.WalkMode;
    const map = mapImage();
    const ctx = canvas.getContext("2d");
    if (box.hidden || !map || !ctx) return;
    const perDegree = map.width / 360;
    const size = SPAN_DEG * perDegree;
    const x = (state.ObserverLong + 180) * perDegree - size / 2;
    const y = (90 - state.ObserverLat) * perDegree - size / 2;
    ctx.clearRect(0, 0, SIZE, SIZE);
    // El mapa se repite a los lados para cruzar el meridiano 180.
    for (const turn of [-map.width, 0, map.width]) ctx.drawImage(map, x + turn, y, size, size, 0, 0, SIZE, SIZE);
    ctx.save();
    ctx.translate(SIZE / 2, SIZE / 2);
    ctx.rotate((state.WalkHeading * Math.PI) / 180);
    ctx.fillStyle = "rgba(255, 150, 80, 0.45)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 36, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.fill();
    ctx.fillStyle = "#ff9650";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // El norte: el mapa no gira, así que siempre arriba.
    ctx.fillStyle = "rgba(9, 14, 24, 0.75)";
    ctx.beginPath();
    ctx.arc(SIZE / 2, 20, 15, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", SIZE / 2, 21);
  };
  state.on(paint);
  paint();
}
