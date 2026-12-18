/**
 * demo-player.ts — reproductor de demos.
 *
 * Port de `earth-sim-godot/demos/demo_player.gd`. Cada demo es una lista de
 * estados y, entre cada par de estados, una animación: se aplica el estado 0,
 * se anima hasta el 1, se aplica el 1, y así hasta el final. Cualquier cambio
 * que haga el usuario detiene la demo, como en la web.
 */

import { pointerIndex, DemoTimeline, type DemoNode } from "../core/demos";
import type { SimState, SavedState } from "./state";

export interface Demo {
  name: string;
  states: SavedState[];
  anims: DemoNode[];
}

export class DemoPlayer {
  readonly names: string[];
  index = -1;
  isPlaying = false;

  private demoState = 0;
  private timeline: DemoTimeline | null = null;
  private values: Record<string, unknown> = {};
  private applying = false;
  /** El estado tal como lo dejó la demo. */
  private written = "";
  private readonly unsubscribe: () => void;

  constructor(
    private readonly state: SimState,
    readonly demos: Demo[],
    private readonly notify: () => void = () => {},
  ) {
    this.names = demos.map((d) => d.name);
    // Para la demo un cambio de quien usa la app, no un aviso de repintado (el
    // relieve que termina de cargar avisa sin cambiar nada).
    this.unsubscribe = state.on(() => {
      const now = JSON.stringify(state.toJSON());
      if (this.applying) this.written = now;
      else if (this.isPlaying && now !== this.written) this.stop();
    });
  }

  start(index: number): void {
    if (index < 0 || index >= this.demos.length) return;
    this.index = index;
    this.demoState = 0;
    this.isPlaying = true;
    this.state.resetView();
    this.applyState(0);
    this.startAnimation();
    this.notify();
  }

  stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.timeline = null;
    this.applying = true;
    // Al parar se quitan el texto y el puntero, como en la web.
    this.state.apply({
      Description: "",
      PointerText: "",
      PointerFrom: [0, 0],
      PointerTo: [0, 0],
    } as unknown as Partial<SavedState>);
    this.applying = false;
    this.notify();
  }

  /** Un paso de la demo, en segundos. Se llama en cada fotograma. */
  step(dt: number): void {
    if (!this.isPlaying || !this.timeline) return;
    this.applying = true;
    const finished = this.timeline.step(dt);
    for (const key of this.timeline.takeChanged()) this.write(key);
    this.state.update();
    this.applying = false;
    if (!finished) return;

    this.demoState += 1;
    const demo = this.demos[this.index];
    if (!demo) return;
    if (this.demoState < demo.anims.length) {
      this.applyState(this.demoState);
      this.startAnimation();
    } else {
      this.applyState(this.demoState);
      this.isPlaying = false;
      this.timeline = null;
      this.notify();
    }
  }

  private startAnimation(): void {
    const demo = this.demos[this.index];
    const tree = demo?.anims[this.demoState];
    if (!tree) return;
    this.values = {};
    for (const ref of DemoTimeline.refs(tree)) this.values[ref] = this.read(ref);
    this.timeline = new DemoTimeline(tree, this.values);
  }

  private applyState(index: number): void {
    const state = this.demos[this.index]?.states[index];
    if (!state) return;
    this.applying = true;
    this.state.apply(state);
    this.applying = false;
  }

  /** Valor de una referencia de animación en el modelo. */
  private read(ref: string): unknown {
    if (ref === "DayOfYear") return Math.floor(this.state.DateTime);
    if (ref === "Time") return ((this.state.DateTime % 1) + 1) % 1 * 24;
    const pointer = pointerIndex(ref);
    if (pointer.name) {
      const list = (this.state as unknown as Record<string, unknown>)[pointer.name];
      return Array.isArray(list) ? list[pointer.index] : 0;
    }
    const model = this.state as unknown as Record<string, unknown>;
    return ref in model ? model[ref] : 0;
  }

  /** Escribe en el modelo una clave que cambió durante la animación. */
  private write(key: string): void {
    if (key === "DayOfYear" || key === "Time") {
      // Una animación puede tocar solo una de las dos: la otra sigue como estaba.
      const day = Number(this.values.DayOfYear ?? Math.floor(this.state.DateTime));
      const clockText = Number(this.values.Time ?? (((this.state.DateTime % 1) + 1) % 1) * 24);
      this.state.DateTime = day + clockText / 24;
      return;
    }
    const pointer = pointerIndex(key);
    if (pointer.name) {
      const list = (this.state as unknown as Record<string, unknown>)[pointer.name];
      if (!Array.isArray(list)) return;
      const copy = [...list];
      copy[pointer.index] = this.values[key];
      (this.state as unknown as Record<string, unknown>)[pointer.name] = copy;
      return;
    }
    const model = this.state as unknown as Record<string, unknown>;
    model[key] = this.values[key];
  }

  dispose(): void {
    this.unsubscribe();
  }
}
