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

export interface NodoDemo {
  TaskList?: NodoDemo[];
  Mode?: "serial" | "parallel";
  Delay?: number;
  ValueRef?: string;
  EndValue?: unknown;
  TimeSpan?: number;
  Sweep?: "linear" | "cosine";
}

export type Valores = Record<string, unknown>;

interface Tarea {
  step(dt: number): number;
}

const esNumero = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

class Hoja implements Tarea {
  private readonly ref: string;
  private readonly fin: unknown;
  private readonly duracion: number;
  private delay: number;
  private readonly barrido: "linear" | "cosine";
  private empezada = false;
  private transcurrido = 0;
  private inicio: unknown = 0;

  constructor(
    private readonly values: Valores,
    private readonly cambiadas: Set<string>,
    nodo: NodoDemo,
  ) {
    this.ref = nodo.ValueRef ?? "";
    this.fin = nodo.EndValue;
    this.duracion = (nodo.TimeSpan ?? 0) / 1000;
    this.delay = (nodo.Delay ?? 0) / 1000;
    this.barrido = nodo.Sweep ?? "linear";
  }

  step(dt: number): number {
    if (this.delay > 0) {
      this.delay -= dt;
      if (this.delay > 0) return -1;
      dt = -this.delay;
      this.delay = 0;
    }
    if (!this.empezada) {
      this.empezada = true;
      this.inicio = this.values[this.ref] ?? 0;
      // Texto y booleanos no se interpolan: se fijan al empezar la tarea.
      if ((!esNumero(this.fin) && typeof this.fin !== "boolean") || this.duracion <= 0) {
        this.escribir(this.fin);
        return dt;
      }
    }
    this.transcurrido += dt;
    if (this.transcurrido >= this.duracion) {
      this.escribir(this.fin);
      return this.transcurrido - this.duracion;
    }
    let t = this.transcurrido / this.duracion;
    if (this.barrido === "cosine") t = 0.5 - 0.5 * Math.cos(Math.PI * t);
    this.escribir(interpolar(this.inicio, this.fin, t));
    return -1;
  }

  private escribir(valor: unknown): void {
    this.values[this.ref] = valor;
    this.cambiadas.add(this.ref);
  }
}

function interpolar(a: unknown, b: unknown, t: number): number {
  const inicio = esNumero(a) ? a : 0;
  const fin = esNumero(b) ? b : 0;
  return inicio + (fin - inicio) * t;
}

class Espera implements Tarea {
  constructor(private restante: number) {}

  step(dt: number): number {
    this.restante -= dt;
    return this.restante > 0 ? -1 : -this.restante;
  }
}

class Serie implements Tarea {
  private indice = 0;
  constructor(private readonly tareas: Tarea[]) {}

  step(dt: number): number {
    while (this.indice < this.tareas.length) {
      const tarea = this.tareas[this.indice];
      if (!tarea) break;
      const sobrante = tarea.step(dt);
      if (sobrante < 0) return -1;
      this.indice += 1;
      dt = sobrante;
    }
    return dt;
  }
}

class Paralelo implements Tarea {
  private readonly hechas: boolean[];
  constructor(private readonly tareas: Tarea[]) {
    this.hechas = new Array(tareas.length).fill(false);
  }

  step(dt: number): number {
    let primero = Number.POSITIVE_INFINITY;
    let todas = true;
    for (let i = 0; i < this.tareas.length; i += 1) {
      if (this.hechas[i]) continue;
      const tarea = this.tareas[i];
      if (!tarea) continue;
      const sobrante = tarea.step(dt);
      if (sobrante < 0) {
        todas = false;
      } else {
        this.hechas[i] = true;
        primero = Math.min(primero, sobrante);
      }
    }
    if (!todas) return -1;
    return Number.isFinite(primero) ? primero : dt;
  }
}

/** Línea de tiempo de una animación; `step` devuelve true al terminar. */
export class LineaDemo {
  readonly values: Valores;
  private readonly raiz: Tarea;
  private readonly cambiadas = new Set<string>();

  constructor(arbol: NodoDemo, values: Valores) {
    this.values = values;
    this.raiz = construir(arbol, values, this.cambiadas);
  }

  /** Referencias de propiedad que usa un árbol (sin repetir). */
  static refs(arbol: NodoDemo): string[] {
    const vistas = new Set<string>();
    const recorrer = (nodo: NodoDemo) => {
      if (nodo.TaskList) for (const hijo of nodo.TaskList) recorrer(hijo);
      else if (nodo.ValueRef) vistas.add(nodo.ValueRef);
    };
    recorrer(arbol);
    return [...vistas];
  }

  /** Avanza `dt` segundos. Devuelve true cuando todas las tareas han terminado. */
  step(dt: number): boolean {
    return this.raiz.step(dt) >= 0;
  }

  /** Claves que cambiaron desde la última llamada. */
  takeChanged(): string[] {
    const claves = [...this.cambiadas];
    this.cambiadas.clear();
    return claves;
  }
}

function construir(nodo: NodoDemo, values: Valores, cambiadas: Set<string>): Tarea {
  if (!nodo.TaskList) return new Hoja(values, cambiadas, nodo);

  const hijos = nodo.TaskList.map((hijo) => construir(hijo, values, cambiadas));
  const cuerpo: Tarea = (nodo.Mode ?? "serial") === "parallel" ? new Paralelo(hijos) : new Serie(hijos);
  const delay = (nodo.Delay ?? 0) / 1000;
  return delay > 0 ? new Serie([new Espera(delay), cuerpo]) : cuerpo;
}

/** "PointerFrom[1]" → {name: "PointerFrom", index: 1}; otra clave → name vacío. */
export function indicePuntero(clave: string): { name: string; index: number } {
  const encontrado = /^(Pointer(?:From|To))\[([01])\]$/.exec(clave);
  if (!encontrado) return { name: "", index: 0 };
  return { name: encontrado[1] ?? "", index: Number(encontrado[2] ?? 0) };
}
