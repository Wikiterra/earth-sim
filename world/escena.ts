/**
 * escena.ts — composición de la escena, cámara orbital y bucle de dibujo.
 *
 * Frontera con three: aquí y solo aquí se construyen objetos de three; el resto
 * del repo trabaja con el estado y la matemática pura.
 */

import type { Texture ,
  Points} from "three";
import {
  Color,
  Group,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { RADIUS_FE, moonLitFraction } from "../core/astro";
import type { Forma } from "../core/geometria-mundo";
import type { Estado } from "../sim/estado";
import {
  cargarMapa,
  colocarLuminaria,
  crearAtmosfera,
  crearDomo,
  crearLuminaria,
  crearRejilla,
  crearToro,
  crearAtmosferaDisco,
} from "./cielo";
import { Paseo } from "./paseo";
import { VistaHorizonte } from "./vista-horizonte";
import { CapasCarta } from "./capas-carta";
import { CapasDiagrama } from "./capas-diagrama";
import {
  ASCENT_MPS,
  MAX_ALTITUDE_M,
  RUN_MPS,
  WALK_FOV,
  WALK_FOV_MIN,
  WALK_MPS,
  paso,
} from "../core/caminante";
import { FOCAL_MARCO_MM, FOCAL_MIN_MM, FOCAL_PRIMERA_MM } from "../core/vista-horizonte";
import { aRadianes, aThree, UNIDADES_POR_KM, vistaOrbital, zoomEfectivo } from "./espacio";
import { construirGeometria, crearMaterial, crearCostado } from "./superficie";

/** Grados girados al arrastrar el ancho completo de la ventana (web: MouseViewRotationIncrement). */
const ROTATE_DEG = 200;
const WHEEL_ZOOM = 1.15;

interface Uniformes {
  mapa: { value: Texture | null };
  sunDir: { value: Vector3 };
  moonDir: { value: Vector3 };
  moonLit: { value: number };
  sunOn: { value: number };
  showShadow: { value: number };
}

export class Escena {
  readonly renderer: WebGLRenderer;
  readonly escena = new Scene();
  readonly camara: PerspectiveCamera;

  private readonly estado: Estado;
  private readonly grupoSuperficie = new Group();
  private readonly grupoCielo = new Group();

  private malla: Mesh | null = null;
  private formaActual: Forma | null = null;
  private rejilla: ReturnType<typeof crearRejilla> | null = null;
  private domo: ReturnType<typeof crearDomo> | null = null;
  private atmosfera: Mesh | null = null;
  private costado: Mesh | null = null;
  private infierno: ReturnType<typeof crearDomo> | null = null;
  private toro: Mesh | null = null;
  private haloDisco: Mesh | null = null;
  /** Grosor del terreno de los mundos planos, en km. */
  private readonly grosorKm = 350;
  private readonly sol: Points = crearLuminaria("sun");
  private readonly luna: Points = crearLuminaria("moon");
  private readonly capasDiagrama = new CapasDiagrama();
  private readonly capasCarta = new CapasCarta();
  private readonly etiquetas = new CSS2DRenderer();
  private readonly horizonte = document.createElement("canvas");
  private readonly prismaticos = crearMarcoPrismaticos();
  private mapa: Texture | null = null;
  private uniformes: Uniformes | null = null;

  private animacion = 0;
  private primerFotograma = false;
  private paseo: Paseo | null = null;
  private vista: VistaHorizonte | null = null;
  private reloj = 0;
  /** Zoom dibujado: persigue a `estado.Zoom` para que la rueda no dé saltos. */
  private zoomSuave = 1.4;
  private readonly teclas = new Set<string>();
  /** Empuje de la palanca táctil: adelante y lateral, de −1 a 1. */
  private empuje = { adelante: 0, lateral: 0 };
  private readonly quitarOyente: () => void;
  private readonly observador: ResizeObserver;

  constructor(
    private readonly contenedor: HTMLElement,
    estado: Estado,
    private readonly opciones: { porFotograma?: (dt: number) => void } = {},
  ) {
    this.estado = estado;

    this.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    contenedor.append(this.renderer.domElement);

    // Las etiquetas de la carta (glifos, signos, estrellas) son DOM encima del lienzo.
    this.etiquetas.domElement.style.position = "absolute";
    this.etiquetas.domElement.style.inset = "0";
    this.etiquetas.domElement.style.pointerEvents = "none";
    this.etiquetas.domElement.style.zIndex = "2";
    this.etiquetas.domElement.className = "etiquetas-carta";
    contenedor.append(this.etiquetas.domElement);

    // Horizonte geométrico y refractado de la vista a pie, encima del WebGL.
    this.horizonte.className = "horizonte";
    this.horizonte.style.position = "absolute";
    this.horizonte.style.inset = "0";
    this.horizonte.style.width = "100%";
    this.horizonte.style.height = "100%";
    this.horizonte.style.pointerEvents = "none";
    this.horizonte.style.zIndex = "1";
    this.horizonte.hidden = true;
    contenedor.append(this.horizonte, this.prismaticos);

    this.camara = new PerspectiveCamera(45, 1, 0.5, 2000);
    this.escena.background = new Color("#05070d");
    this.escena.add(this.grupoSuperficie, this.grupoCielo, this.capasDiagrama.grupo, this.capasCarta.grupo);
    this.grupoCielo.add(this.sol, this.luna);

    void cargarMapa()
      .then((textura) => {
        this.mapa = textura;
        if (this.uniformes) this.uniformes.mapa.value = textura;
        this.actualizar();
      })
      .catch(() => {
        /* sin mapa queda el material oscuro; el resto de la escena funciona */
      });

    this.quitarOyente = estado.on(() => this.actualizar());
    this.instalarEntrada();
    this.observador = new ResizeObserver(() => this.redimensionar());
    this.observador.observe(contenedor);
    this.redimensionar();
    this.actualizar();
    this.animar();
  }

  private crearMalla(forma: Forma): void {
    if (this.malla) {
      this.grupoSuperficie.remove(this.malla);
      this.malla.geometry.dispose();
      (this.malla.material as unknown as { dispose: () => void }).dispose();
    }
    if (this.rejilla) {
      this.grupoCielo.remove(this.rejilla);
      this.rejilla.geometry.dispose();
    }
    if (this.domo) {
      this.grupoCielo.remove(this.domo);
      this.domo.geometry.dispose();
    }
    if (this.atmosfera) {
      this.grupoCielo.remove(this.atmosfera);
      this.atmosfera.geometry.dispose();
      this.atmosfera = null;
    }
    if (this.costado) {
      this.grupoSuperficie.remove(this.costado);
      this.costado.geometry.dispose();
      this.costado = null;
    }
    for (const objeto of [this.infierno, this.toro, this.haloDisco]) {
      if (!objeto) continue;
      this.grupoCielo.remove(objeto);
      objeto.geometry.dispose();
    }
    this.infierno = null;
    this.toro = null;
    this.haloDisco = null;

    const material = crearMaterial(this.mapa);
    this.uniformes = material.uniforms as unknown as Uniformes;
    this.malla = new Mesh(construirGeometria(forma, RADIUS_FE), material);
    this.grupoSuperficie.add(this.malla);

    this.rejilla = crearRejilla(forma, RADIUS_FE);
    this.grupoCielo.add(this.rejilla);

    this.domo = crearDomo();
    this.grupoCielo.add(this.domo);

    // El halo atmosférico solo tiene sentido en el globo: es la penumbra real
    // del terminador. En disco y rectángulo el día/noche es del modelo, no del Sol.
    if (forma === "sphere") {
      this.atmosfera = crearAtmosfera(RADIUS_FE);
      this.grupoCielo.add(this.atmosfera);
    }

    // Grosor del terreno: sin él los mundos planos son una hoja de papel.
    this.costado = crearCostado(forma, RADIUS_FE, this.grosorKm);
    if (this.costado) this.grupoSuperficie.add(this.costado);

    if (forma === "disc") {
      // Dos cúpulas: la del cielo (arriba) y la inferior, el "infierno".
      this.infierno = crearDomo("#ff7a4d", 0.16);
      this.grupoCielo.add(this.infierno);
      // Toro electromagnético y halo atmosférico del borde.
      this.toro = crearToro(RADIUS_FE * 1.012, 55);
      this.toro.position.y = 0.06;
      this.haloDisco = crearAtmosferaDisco(RADIUS_FE);
      this.grupoCielo.add(this.toro, this.haloDisco);
    }

    this.formaActual = forma;
  }

  actualizar(): void {
    const e = this.estado;
    if (this.formaActual !== e.WorldShape) this.crearMalla(e.WorldShape);

    const u = this.uniformes;
    if (u) {
      const sub = e.derived.SunSubPoint as { lat: number; lng: number };
      const subLuna = e.derived.MoonSubPoint as { lat: number; lng: number };
      const solLat = aRadianes(sub.lat);
      const solLng = aRadianes(sub.lng);
      const lunaLat = aRadianes(subLuna.lat);
      const lunaLng = aRadianes(subLuna.lng);
      // Dirección en el marco fijo a la Tierra (x,y,z del modelo): el shader
      // calcula la normal desde la UV con esas mismas coordenadas.
      u.sunDir.value.set(Math.cos(solLat) * Math.cos(solLng), Math.cos(solLat) * Math.sin(solLng), Math.sin(solLat));
      u.moonDir.value.set(Math.cos(lunaLat) * Math.cos(lunaLng), Math.cos(lunaLat) * Math.sin(lunaLng), Math.sin(lunaLat));
      u.moonLit.value = moonLitFraction(
        e.derived.MoonCelestCoord as unknown as [number, number, number],
        e.derived.SunCelestCoord as unknown as [number, number, number],
      );
      u.sunOn.value = e.ShowSun ? 1 : 0;
      u.showShadow.value = e.ShowShadow ? 1 : 0;
      if (this.mapa) u.mapa.value = this.mapa;

      if (this.atmosfera) {
        const halo = this.atmosfera.material as unknown as { uniforms: { sunDir: { value: Vector3 } } };
        // El halo va en coordenadas de escena: el mismo giro modelo → three.
        halo.uniforms.sunDir.value.set(
          Math.cos(solLat) * Math.cos(solLng),
          Math.sin(solLat),
          -Math.cos(solLat) * Math.sin(solLng),
        );
      }
    }

    if (this.rejilla) this.rejilla.visible = e.ShowFeGrid;
    if (this.domo) {
      // Una sola cúpula general, y solo para el disco: en el globo no hay domo
      // y en el rectángulo el cielo es el plano de arriba.
      this.domo.visible = e.ShowDomeGrid && e.WorldShape === "disc";
      const radio = e.DomeSize * RADIUS_FE * UNIDADES_POR_KM;
      const altura = e.DomeHeight * UNIDADES_POR_KM;
      this.domo.scale.set(radio, altura, radio);
    }
    if (this.infierno) {
      const radio = e.DomeSize * RADIUS_FE * UNIDADES_POR_KM;
      const altura = e.DomeHeight * UNIDADES_POR_KM;
      this.infierno.visible = e.ShowDomeGrid && e.WorldShape === "disc";
      this.infierno.scale.set(radio, -altura, radio);
    }
    if (this.haloDisco) this.haloDisco.visible = e.WorldShape === "disc";
    if (this.toro) {
      this.toro.visible = e.WorldShape === "disc";
      const radio = e.DomeSize * RADIUS_FE * UNIDADES_POR_KM;
      this.toro.scale.setScalar(radio / (RADIUS_FE * UNIDADES_POR_KM));
    }

    this.capasDiagrama.actualizar(e);
    this.capasCarta.actualizar(e);

    colocarLuminaria(this.sol, e.derived.SunScenePos as number[]);
    this.sol.visible = e.ShowSun;
    colocarLuminaria(this.luna, e.derived.MoonScenePos as number[]);
    this.luna.visible = e.ShowMoon;

    // Modo Explorar: escena aparte, en metros y con luz real.
    if (e.WalkMode && !this.paseo) {
      this.paseo = new Paseo(e, this.renderer);
      this.paseo.redimensionar(this.renderer.domElement.clientWidth || 1, this.renderer.domElement.clientHeight || 1);
    }
    this.horizonte.hidden = !e.WalkMode;
    this.prismaticos.toggleAttribute("hidden", !(e.HorizonMode && e.FocalMm >= FOCAL_MARCO_MM));
    if (this.paseo) {
      if (!e.WalkMode) {
        this.paseo.dispose();
        this.paseo = null;
      } else {
        this.paseo.actualizar();
      }
    }

    if (e.HorizonMode) {
      if (!this.vista) {
        this.vista = new VistaHorizonte(e);
        this.vista.redimensionar(this.renderer.domElement.clientWidth || 1, this.renderer.domElement.clientHeight || 1);
      }
      this.vista.actualizar();
    } else if (this.vista) {
      this.vista.dispose();
      this.vista = null;
    }

    this.colocarCamara();
  }

  private colocarCamara(): void {
    const e = this.estado;
    const objetivo = aThree(e.derived.ObserverFeCoord as number[]);
    // Al acercar, el centro de la vista pasa del observador al centro del
    // mundo, y a media altura del domo (como en la web).
    // Zoom al centro de la escena: el origen es el centro de cada forma
    // (polo norte del disco, centro del mapa, centro del globo).
    const centro = new Vector3(0, 0, 0);
    void objetivo;

    const h = aRadianes(e.CameraDirection);
    const v = aRadianes(e.CameraHeight);
    const d = e.CameraDistance * UNIDADES_POR_KM;
    // Modelo z-arriba a three Y-arriba: (x, y, z) → (x, z, −y).
    const ojo = centro.clone().add(new Vector3(d * Math.cos(v) * Math.cos(h), d * Math.sin(v), -d * Math.cos(v) * Math.sin(h)));

    const ancho = this.renderer.domElement.clientWidth || 1;
    const alto = this.renderer.domElement.clientHeight || 1;
    const vista = vistaOrbital(ojo.length() / UNIDADES_POR_KM, zoomEfectivo(this.zoomSuave, ancho / alto));
    this.camara.fov = vista.fov;
    if (vista.scale !== 1) ojo.multiplyScalar(vista.scale).sub(centro.clone().multiplyScalar(1 - vista.scale));

    this.camara.position.copy(ojo);
    this.camara.up.set(0, 1, 0);
    this.camara.lookAt(centro);
    // Sin esto el fov cambia pero se sigue dibujando con la proyección anterior.
    this.camara.updateProjectionMatrix();
  }

  private redimensionar(): void {
    const ancho = this.contenedor.clientWidth || 1;
    const alto = this.contenedor.clientHeight || 1;
    this.renderer.setSize(ancho, alto, false);
    this.etiquetas.setSize(ancho, alto);
    this.camara.aspect = ancho / alto;
    this.camara.updateProjectionMatrix();
    this.paseo?.redimensionar(ancho, alto);
    this.vista?.redimensionar(ancho, alto);
    this.colocarCamara();
  }

  empujar(adelante: number, lateral: number): void {
    this.empuje = { adelante, lateral };
  }

  /** La rueda, el pellizco o los botones +/−: telescopio a pie, zoom orbital en el resto. */
  acercar(factor: number): void {
    const e = this.estado;
    if (e.HorizonMode) {
      // Alejar por debajo de la focal mínima vuelve a la tercera persona.
      if (factor < 1 && e.FocalMm * factor < FOCAL_MIN_MM) {
        e.HorizonMode = false;
        e.WalkFov = WALK_FOV;
      } else e.FocalMm *= factor;
    } else if (e.WalkMode) {
      // Acercar pasado el hombro del personaje entra en sus ojos.
      const fov = e.WalkFov / factor;
      if (fov < WALK_FOV_MIN) {
        e.HorizonMode = true;
        e.FocalMm = FOCAL_PRIMERA_MM;
      } else e.WalkFov = fov;
    } else {
      e.Zoom *= factor;
    }
    e.update();
  }

  private instalarEntrada(): void {
    const lienzo = this.renderer.domElement;
    /** Punteros apoyados: uno arrastra, dos pellizcan. */
    const punteros = new Map<number, { x: number; y: number }>();
    const separacion = () => {
      const [a, b] = [...punteros.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };

    lienzo.addEventListener("pointerdown", (ev) => {
      punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      lienzo.setPointerCapture(ev.pointerId);
    });
    const soltar = (ev: PointerEvent) => {
      punteros.delete(ev.pointerId);
      if (lienzo.hasPointerCapture(ev.pointerId)) lienzo.releasePointerCapture(ev.pointerId);
    };
    lienzo.addEventListener("pointerup", soltar);
    lienzo.addEventListener("pointercancel", soltar);
    lienzo.addEventListener("pointermove", (ev) => {
      const previo = punteros.get(ev.pointerId);
      if (!previo) return;
      const antes = separacion();
      punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (punteros.size > 1) {
        const despues = separacion();
        if (antes > 0 && despues > 0) this.acercar(despues / antes);
        return;
      }
      const ancho = lienzo.clientWidth || 1;
      const alto = lienzo.clientHeight || 1;
      const dx = ev.clientX - previo.x;
      const dy = ev.clientY - previo.y;
      if (this.vista) {
        // Con telescopio el arrastre gira lo que abarca la vista, no 200°.
        const vertical = this.vista.camara.fov;
        this.estado.WalkHeading -= (dx / alto) * vertical;
        this.estado.WalkPitch -= (dy / alto) * vertical;
      } else if (this.estado.WalkMode) {
        // Mirar: el rumbo gira con el arrastre horizontal y el cabeceo con el vertical.
        this.estado.WalkHeading -= (dx / ancho) * ROTATE_DEG;
        this.estado.WalkPitch -= (dy / alto) * ROTATE_DEG * 0.6;
      } else {
        this.estado.CameraDirection -= (dx / ancho) * ROTATE_DEG;
        this.estado.CameraHeight += (dy / alto) * ROTATE_DEG;
      }
      this.estado.update();
    });

    // Rueda en toda la ventana: con el puntero sobre el HUD o la lectura
    // también hace zoom, salvo dentro de un control o del panel de la carta.
    window.addEventListener(
      "wheel",
      (ev) => {
        const objetivo = ev.target as HTMLElement | null;
        if (objetivo?.closest("input, select, textarea, .panel-carta, .panel-horizonte")) return;
        ev.preventDefault();
        // A pie la rueda es el telescopio (campo de visión), no el zoom orbital.
        const paso = this.estado.WalkMode ? 1.12 : WHEEL_ZOOM;
        this.acercar(ev.deltaY < 0 ? paso : 1 / paso);
      },
      { passive: false },
    );

    const alPulsar = (ev: KeyboardEvent) => {
      // Un control enfocado (la barra de altura) ya se ha quedado con la tecla.
      if (ev.target instanceof HTMLInputElement || ev.defaultPrevented) return;
      this.teclas.add(ev.code);
      // V: tercera o primera persona.
      if (ev.code === "KeyV" && !ev.repeat && this.estado.WalkMode) {
        this.estado.HorizonMode = !this.estado.HorizonMode;
        this.estado.FocalMm = FOCAL_PRIMERA_MM;
        this.estado.WalkFov = WALK_FOV;
        this.estado.update();
      }
      if (ev.code === "KeyE" || ev.code === "KeyQ") ev.preventDefault();
    };
    const alSoltar = (ev: KeyboardEvent) => this.teclas.delete(ev.code);
    window.addEventListener("keydown", alPulsar);
    window.addEventListener("keyup", alSoltar);
  }

  private animar = (): void => {
    this.animacion = requestAnimationFrame(this.animar);
    const ahora = performance.now();
    const dt = this.reloj ? Math.min((ahora - this.reloj) / 1000, 0.1) : 0;
    this.reloj = ahora;
    this.opciones.porFotograma?.(dt);
    const objetivo = this.estado.Zoom;
    this.zoomSuave += (objetivo - this.zoomSuave) * Math.min(1, dt * 9);
    if (Math.abs(objetivo - this.zoomSuave) > 0.001) this.colocarCamara();

    if (this.vista) {
      this.moverCaminante(dt);
      // `moverCaminante` puede haber salido del modo desde un suscriptor.
      if (this.vista) {
        this.renderer.render(this.vista.escena, this.vista.camara);
        const ancho = this.renderer.domElement.clientWidth || 1;
        const alto = this.renderer.domElement.clientHeight || 1;
        this.vista.dibujarLineas(this.horizonte, ancho, alto, Math.min(window.devicePixelRatio, 2));
      }
    } else if (this.estado.WalkMode && this.paseo) {
      this.moverCaminante(dt);
      this.renderer.render(this.paseo.escena, this.paseo.camara);
      const ancho = this.renderer.domElement.clientWidth || 1;
      const alto = this.renderer.domElement.clientHeight || 1;
      this.paseo.dibujarHorizonte(this.horizonte, ancho, alto, Math.min(window.devicePixelRatio, 2));
    } else {
      this.renderer.render(this.escena, this.camara);
      this.etiquetas.render(this.escena, this.camara);
      this.capasCarta.actualizarCamara(this.camara, this.renderer.domElement.clientHeight || 1);
    }

    if (this.toro && this.toro.visible) {
      this.toro.rotation.z += dt * 0.12;
      const material = this.toro.material as unknown as { opacity: number };
      material.opacity = 0.55 + 0.2 * Math.sin(ahora * 0.002);
    }

    if (!this.primerFotograma) {
      this.primerFotograma = true;
      performance.mark("earthsim:primer-fotograma");
    }
  };

  /** Teclado del caminante: WASD/flechas andan, Q/E suben y bajan, Mayús corre. */
  private moverCaminante(dt: number): void {
    if (dt <= 0) return;
    const t = this.teclas;
    const adelante = (t.has("KeyW") || t.has("ArrowUp") ? 1 : 0) - (t.has("KeyS") || t.has("ArrowDown") ? 1 : 0) + this.empuje.adelante;
    const lateral = (t.has("KeyD") || t.has("ArrowRight") ? 1 : 0) - (t.has("KeyA") || t.has("ArrowLeft") ? 1 : 0) + this.empuje.lateral;
    const subir = (t.has("KeyE") ? 1 : 0) - (t.has("KeyQ") ? 1 : 0);
    const rapido = t.has("ShiftLeft") || t.has("ShiftRight");

    if (subir !== 0) {
      this.estado.WalkAltitude = Math.min(Math.max(this.estado.WalkAltitude + subir * ASCENT_MPS * dt, 1.7), MAX_ALTITUDE_M);
    }
    if (adelante === 0 && lateral === 0) {
      if (subir !== 0) this.estado.update();
      return;
    }

    const actual = {
      lat: this.estado.ObserverLat,
      lng: this.estado.ObserverLong,
      heading: this.estado.WalkHeading,
      pitch: this.estado.WalkPitch,
    };
    const siguiente = paso(actual, adelante, lateral, 0, 0, dt, rapido ? RUN_MPS : WALK_MPS);
    this.estado.ObserverLat = siguiente.lat;
    this.estado.ObserverLong = siguiente.lng;
    this.estado.update();
  }

  dispose(): void {
    cancelAnimationFrame(this.animacion);
    this.quitarOyente();
    this.observador.disconnect();
    this.capasDiagrama.dispose();
    this.capasCarta.dispose();
    this.etiquetas.domElement.remove();
    this.horizonte.remove();
    this.prismaticos.remove();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}


/** Dos círculos sobre fondo negro, encima de la vista y sin capturar punteros. */
function crearMarcoPrismaticos(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "prismaticos");
  svg.setAttribute("viewBox", "0 0 130 100");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("hidden", "");
  svg.innerHTML =
    '<defs><mask id="hueco-prismaticos"><rect x="-500" y="-500" width="1130" height="1100" fill="white"/>' +
    '<circle cx="47" cy="50" r="49" fill="black"/><circle cx="83" cy="50" r="49" fill="black"/></mask></defs>' +
    '<rect x="-500" y="-500" width="1130" height="1100" fill="black" fill-opacity="0.9" mask="url(#hueco-prismaticos)"/>';
  return svg;
}
