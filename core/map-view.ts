/**
 * map-view.ts — qué trozo del mapa entero (2:1) se ve: escala y centro. Sin DOM.
 */

export interface MapView {
  /** 1: el mapa cabe entero. */
  scale: number;
  /** Punto del mapa en el centro de la ventana, 0..1. */
  x: number;
  y: number;
}

export const MAX_MAP_SCALE = 12;

/** Ancho del mapa en píxeles; el alto es la mitad. */
export const mapWidth = (view: MapView, w: number, h: number): number => Math.min(w, h * 2) * view.scale;

/** Sin huecos: el eje que cabe va centrado y el que no, no pasa del borde. */
export function clampMap(view: MapView, w: number, h: number): MapView {
  const scale = Math.min(Math.max(view.scale, 1), MAX_MAP_SCALE);
  const width = mapWidth({ ...view, scale }, w, h);
  const axis = (center: number, half: number) => (half >= 0.5 ? 0.5 : Math.min(Math.max(center, half), 1 - half));
  return { scale, x: axis(view.x, w / 2 / width), y: axis(view.y, h / width) };
}

/** Punto del mapa (0..1) bajo un píxel de la ventana. */
export function mapPoint(view: MapView, w: number, h: number, px: number, py: number): { x: number; y: number } {
  const width = mapWidth(view, w, h);
  return { x: view.x + (px - w / 2) / width, y: view.y + (py - h / 2) / (width / 2) };
}

/** Amplía `factor` veces dejando quieto lo que hay bajo (px, py). */
export function zoomMap(view: MapView, w: number, h: number, factor: number, px: number, py: number): MapView {
  const fixed = mapPoint(view, w, h, px, py);
  const scale = Math.min(Math.max(view.scale * factor, 1), MAX_MAP_SCALE);
  const width = mapWidth({ ...view, scale }, w, h);
  return clampMap({ scale, x: fixed.x - (px - w / 2) / width, y: fixed.y - (py - h / 2) / (width / 2) }, w, h);
}

/** Arrastra el mapa (dx, dy) píxeles. */
export function panMap(view: MapView, w: number, h: number, dx: number, dy: number): MapView {
  const width = mapWidth(view, w, h);
  return clampMap({ ...view, x: view.x - dx / width, y: view.y - dy / (width / 2) }, w, h);
}
