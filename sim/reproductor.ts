/**
 * reproductor.ts — reproductor de demos.
 *
 * Port de `earth-sim-godot/demos/demo_player.gd`. Cada demo es una lista de
 * estados y, entre cada par de estados, una animación: se aplica el estado 0,
 * se anima hasta el 1, se aplica el 1, y así hasta el final. Cualquier cambio
 * que haga el usuario detiene la demo, como en la web.
 */

import { indicePuntero, LineaDemo, type NodoDemo } from "../core/demos";
import type { Estado, EstadoGuardado } from "./estado";

export interface Demo {
  name: string;
  states: EstadoGuardado[];
  anims: NodoDemo[];
}

export class Reproductor {
  readonly nombres: string[];
  indice = -1;
  reproduciendo = false;

  private estadoDemo = 0;
  private linea: LineaDemo | null = null;
  private valores: Record<string, unknown> = {};
  private aplicando = false;
  private readonly quitarOyente: () => void;

  constructor(
    private readonly estado: Estado,
    readonly demos: Demo[],
    private readonly avisar: () => void = () => {},
  ) {
    this.nombres = demos.map((d) => d.name);
    this.quitarOyente = estado.on(() => {
      if (this.reproduciendo && !this.aplicando) this.stop();
    });
  }

  start(indice: number): void {
    if (indice < 0 || indice >= this.demos.length) return;
    this.indice = indice;
    this.estadoDemo = 0;
    this.reproduciendo = true;
    this.aplicarEstado(0);
    this.empezarAnimacion();
    this.avisar();
  }

  stop(): void {
    if (!this.reproduciendo) return;
    this.reproduciendo = false;
    this.linea = null;
    this.aplicando = true;
    // Al parar se quitan el texto y el puntero, como en la web.
    this.estado.aplicar({
      Description: "",
      PointerText: "",
      PointerFrom: [0, 0],
      PointerTo: [0, 0],
    } as unknown as Partial<EstadoGuardado>);
    this.aplicando = false;
    this.avisar();
  }

  /** Un paso de la demo, en segundos. Se llama en cada fotograma. */
  step(dt: number): void {
    if (!this.reproduciendo || !this.linea) return;
    this.aplicando = true;
    const terminada = this.linea.step(dt);
    for (const clave of this.linea.takeChanged()) this.escribir(clave);
    this.estado.update();
    this.aplicando = false;
    if (!terminada) return;

    this.estadoDemo += 1;
    const demo = this.demos[this.indice];
    if (!demo) return;
    if (this.estadoDemo < demo.anims.length) {
      this.aplicarEstado(this.estadoDemo);
      this.empezarAnimacion();
    } else {
      this.aplicarEstado(this.estadoDemo);
      this.reproduciendo = false;
      this.linea = null;
      this.avisar();
    }
  }

  private empezarAnimacion(): void {
    const demo = this.demos[this.indice];
    const arbol = demo?.anims[this.estadoDemo];
    if (!arbol) return;
    this.valores = {};
    for (const ref of LineaDemo.refs(arbol)) this.valores[ref] = this.leer(ref);
    this.linea = new LineaDemo(arbol, this.valores);
  }

  private aplicarEstado(indice: number): void {
    const estado = this.demos[this.indice]?.states[indice];
    if (!estado) return;
    this.aplicando = true;
    this.estado.aplicar(estado);
    this.aplicando = false;
  }

  /** Valor de una referencia de animación en el modelo. */
  private leer(ref: string): unknown {
    if (ref === "DayOfYear") return Math.floor(this.estado.DateTime);
    if (ref === "Time") return ((this.estado.DateTime % 1) + 1) % 1 * 24;
    const puntero = indicePuntero(ref);
    if (puntero.name) {
      const lista = (this.estado as unknown as Record<string, unknown>)[puntero.name];
      return Array.isArray(lista) ? lista[puntero.index] : 0;
    }
    const modelo = this.estado as unknown as Record<string, unknown>;
    return ref in modelo ? modelo[ref] : 0;
  }

  /** Escribe en el modelo una clave que cambió durante la animación. */
  private escribir(clave: string): void {
    if (clave === "DayOfYear" || clave === "Time") {
      // Una animación puede tocar solo una de las dos: la otra sigue como estaba.
      const dia = Number(this.valores.DayOfYear ?? Math.floor(this.estado.DateTime));
      const hora = Number(this.valores.Time ?? (((this.estado.DateTime % 1) + 1) % 1) * 24);
      this.estado.DateTime = dia + hora / 24;
      return;
    }
    const puntero = indicePuntero(clave);
    if (puntero.name) {
      const lista = (this.estado as unknown as Record<string, unknown>)[puntero.name];
      if (!Array.isArray(lista)) return;
      const copia = [...lista];
      copia[puntero.index] = this.valores[clave];
      (this.estado as unknown as Record<string, unknown>)[puntero.name] = copia;
      return;
    }
    const modelo = this.estado as unknown as Record<string, unknown>;
    modelo[clave] = this.valores[clave];
  }

  dispose(): void {
    this.quitarOyente();
  }
}
