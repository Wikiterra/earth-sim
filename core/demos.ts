/**
 * demos.ts — línea de tiempo de una animación de demo.
 *
 * Port de `earth-sim-godot/core/demo_timeline.gd` (que porta el motor de
 * jsgraph). Tareas en serie o en paralelo, retardos, barrido lineal o coseno y
 * valores que se fijan de golpe (texto, booleanos, tareas sin duración).
 *
 * Trabaja sobre un diccionario `values` que el llamador rellena con los valores
 * actuales. Cada paso devuelve qué claves cambiaron para que el llamador las
 * escriba en el estado. Los tiempos del árbol van en milisegundos, como en el
 * archivo de datos.
 */

export interface DemoNode {
  TaskList?: DemoNode[];
  Mode?: "serial" | "parallel";
  Delay?: number;
  ValueRef?: string;
  EndValue?: unknown;
  TimeSpan?: number;
  Sweep?: "linear" | "cosine";
}

export type ValueBag = Record<string, unknown>;

interface Task {
  step(dt: number): number;
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

class Leaf implements Task {
  private readonly ref: string;
  private readonly end: unknown;
  private readonly duration: number;
  private delay: number;
  private readonly sweepSpec: "linear" | "cosine";
  private started = false;
  private elapsed = 0;
  private start: unknown = 0;

  constructor(
    private readonly values: ValueBag,
    private readonly changedKeys: Set<string>,
    node: DemoNode,
  ) {
    this.ref = node.ValueRef ?? "";
    this.end = node.EndValue;
    this.duration = (node.TimeSpan ?? 0) / 1000;
    this.delay = (node.Delay ?? 0) / 1000;
    this.sweepSpec = node.Sweep ?? "linear";
  }

  step(dt: number): number {
    if (this.delay > 0) {
      this.delay -= dt;
      if (this.delay > 0) return -1;
      dt = -this.delay;
      this.delay = 0;
    }
    if (!this.started) {
      this.started = true;
      this.start = this.values[this.ref] ?? 0;
      // Texto y booleanos no se interpolan: se fijan al empezar la tarea.
      if ((!isNumber(this.end) && typeof this.end !== "boolean") || this.duration <= 0) {
        this.write(this.end);
        return dt;
      }
    }
    this.elapsed += dt;
    if (this.elapsed >= this.duration) {
      this.write(this.end);
      return this.elapsed - this.duration;
    }
    let t = this.elapsed / this.duration;
    if (this.sweepSpec === "cosine") t = 0.5 - 0.5 * Math.cos(Math.PI * t);
    this.write(interpolate(this.start, this.end, t));
    return -1;
  }

  private write(value: unknown): void {
    this.values[this.ref] = value;
    this.changedKeys.add(this.ref);
  }
}

function interpolate(a: unknown, b: unknown, t: number): number {
  const start = isNumber(a) ? a : 0;
  const end = isNumber(b) ? b : 0;
  return start + (end - start) * t;
}

class Wait implements Task {
  constructor(private remaining: number) {}

  step(dt: number): number {
    this.remaining -= dt;
    return this.remaining > 0 ? -1 : -this.remaining;
  }
}

class Series implements Task {
  private index = 0;
  constructor(private readonly tasks: Task[]) {}

  step(dt: number): number {
    while (this.index < this.tasks.length) {
      const task = this.tasks[this.index];
      if (!task) break;
      const leftover = task.step(dt);
      if (leftover < 0) return -1;
      this.index += 1;
      dt = leftover;
    }
    return dt;
  }
}

class Parallel implements Task {
  private readonly done: boolean[];
  constructor(private readonly tasks: Task[]) {
    this.done = new Array(tasks.length).fill(false);
  }

  step(dt: number): number {
    let first = Number.POSITIVE_INFINITY;
    let all = true;
    for (let i = 0; i < this.tasks.length; i += 1) {
      if (this.done[i]) continue;
      const task = this.tasks[i];
      if (!task) continue;
      const leftover = task.step(dt);
      if (leftover < 0) {
        all = false;
      } else {
        this.done[i] = true;
        first = Math.min(first, leftover);
      }
    }
    if (!all) return -1;
    return Number.isFinite(first) ? first : dt;
  }
}

/** Línea de tiempo de una animación; `step` devuelve true al terminar. */
export class DemoTimeline {
  readonly values: ValueBag;
  private readonly root: Task;
  private readonly changedKeys = new Set<string>();

  constructor(tree: DemoNode, values: ValueBag) {
    this.values = values;
    this.root = build(tree, values, this.changedKeys);
  }

  /** Referencias de propiedad que usa un árbol (sin repetir). */
  static refs(tree: DemoNode): string[] {
    const views = new Set<string>();
    const walk = (node: DemoNode) => {
      if (node.TaskList) for (const child of node.TaskList) walk(child);
      else if (node.ValueRef) views.add(node.ValueRef);
    };
    walk(tree);
    return [...views];
  }

  /** Avanza `dt` segundos. Devuelve true cuando todas las tareas han terminado. */
  step(dt: number): boolean {
    return this.root.step(dt) >= 0;
  }

  /** Claves que cambiaron desde la última llamada. */
  takeChanged(): string[] {
    const keys = [...this.changedKeys];
    this.changedKeys.clear();
    return keys;
  }
}

function build(node: DemoNode, values: ValueBag, changedKeys: Set<string>): Task {
  if (!node.TaskList) return new Leaf(values, changedKeys, node);

  const children = node.TaskList.map((child) => build(child, values, changedKeys));
  const body: Task = (node.Mode ?? "serial") === "parallel" ? new Parallel(children) : new Series(children);
  const delay = (node.Delay ?? 0) / 1000;
  return delay > 0 ? new Series([new Wait(delay), body]) : body;
}

/** "PointerFrom[1]" → {name: "PointerFrom", index: 1}; otra clave → name vacío. */
export function pointerIndex(key: string): { name: string; index: number } {
  const found = /^(Pointer(?:From|To))\[([01])\]$/.exec(key);
  if (!found) return { name: "", index: 0 };
  return { name: found[1] ?? "", index: Number(found[2] ?? 0) };
}

/**
 * La misma demo con las horas corridas `days`. Las del archivo se ajustaron al
 * Sol medio; con el real, los ortos y ocasos necesitan la ecuación del tiempo.
 */
export function shiftClock<T>(demo: T, days: number): T {
  return JSON.parse(JSON.stringify(demo), (_key, node: unknown) => {
    if (node === null || typeof node !== "object") return node;
    const item = node as Record<string, unknown>;
    if (typeof item.DateTime === "number") item.DateTime += days;
    if (typeof item.EndValue === "number") {
      if (item.ValueRef === "DateTime") item.EndValue += days;
      if (item.ValueRef === "Time") item.EndValue += days * 24;
    }
    return item;
  }) as T;
}
