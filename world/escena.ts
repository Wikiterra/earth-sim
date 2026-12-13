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
import { RADIUS_FE, moonLitFraction } from "../core/astro";
import type { Forma } from "../core/geometria-mundo";
import type { Estado } from "../sim/estado";
import {
  cargarMapa,
  colocarLuminaria,
  crearAtmosfera,
  crearDomo,
  crearEstrellas,
  crearLuminaria,
  crearRejilla,
} from "./cielo";
import { aRadianes, aThree, UNIDADES_POR_KM, vistaOrbital, zoomEfectivo } from "./espacio";
import { construirGeometria, crearMaterial } from "./superficie";

/** Grados girados al arrastrar el ancho completo de la ventana (web: MouseViewRotationIncrement). */
const ROTATE_DEG = 200;
const WHEEL_ZOOM = 1.1;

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
  private domoPersonal: ReturnType<typeof crearDomo> | null = null;
  private estrellas: ReturnType<typeof crearEstrellas> | null = null;
  private atmosfera: Mesh | null = null;
  private readonly sol: Points = crearLuminaria("sun");
  private readonly luna: Points = crearLuminaria("moon");
  private mapa: Texture | null = null;
  private uniformes: Uniformes | null = null;

  private animacion = 0;
  private primerFotograma = false;
  private arrastrando = false;
  private readonly quitarOyente: () => void;
  private readonly observador: ResizeObserver;

  constructor(private readonly contenedor: HTMLElement, estado: Estado) {
    this.estado = estado;

    this.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    contenedor.append(this.renderer.domElement);

    this.camara = new PerspectiveCamera(45, 1, 0.5, 2000);
    this.escena.background = new Color("#05070d");
    this.escena.add(this.grupoSuperficie, this.grupoCielo);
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

    const material = crearMaterial(this.mapa);
    this.uniformes = material.uniforms as unknown as Uniformes;
    this.malla = new Mesh(construirGeometria(forma, RADIUS_FE), material);
    this.grupoSuperficie.add(this.malla);

    this.rejilla = crearRejilla(forma, RADIUS_FE);
    this.grupoCielo.add(this.rejilla);

    this.domo = crearDomo(this.estado.DomeSize * RADIUS_FE, this.estado.DomeHeight);
    this.grupoCielo.add(this.domo);

    // El halo atmosférico solo tiene sentido en el globo: es la penumbra real
    // del terminador. En disco y rectángulo el día/noche es del modelo, no del Sol.
    if (forma === "sphere") {
      this.atmosfera = crearAtmosfera(RADIUS_FE);
      this.grupoCielo.add(this.atmosfera);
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
      this.domo.visible = e.ShowDomeGrid;
      const radio = e.DomeSize * RADIUS_FE * UNIDADES_POR_KM;
      const altura = e.DomeHeight * UNIDADES_POR_KM;
      this.domo.scale.set(radio, altura, radio);
    }

    if (e.ShowSphere) {
      if (!this.domoPersonal) {
        this.domoPersonal = crearDomo(e.RadiusSphere, e.RadiusSphere, "#c8d8ff", 0.3);
        this.grupoCielo.add(this.domoPersonal);
      }
      this.domoPersonal.visible = true;
      this.domoPersonal.position.copy(aThree(e.derived.ObserverFeCoord as number[]));
      const r = e.RadiusSphere * UNIDADES_POR_KM;
      this.domoPersonal.scale.set(r, r, r);
    } else if (this.domoPersonal) {
      this.domoPersonal.visible = false;
    }

    if (e.ShowStars && !this.estrellas) {
      this.estrellas = crearEstrellas();
      this.grupoCielo.add(this.estrellas);
    }
    if (this.estrellas) this.estrellas.visible = e.ShowStars;

    colocarLuminaria(this.sol, e.derived.SunScenePos as number[]);
    this.sol.visible = e.ShowSun;
    colocarLuminaria(this.luna, e.derived.MoonScenePos as number[]);
    this.luna.visible = e.ShowMoon;

    this.colocarCamara();
  }

  private colocarCamara(): void {
    const e = this.estado;
    const objetivo = aThree(e.derived.ObserverFeCoord as number[]);
    // Al acercar, el centro de la vista pasa del observador al centro del
    // mundo, y a media altura del domo (como en la web).
    const t = Math.pow(Math.min(Math.max((e.Zoom - 1) / 9, 0), 1) - 1, 4);
    const centro = objetivo.clone().multiplyScalar(1 - t);
    centro.y = centro.y * (1 - t) + (e.DomeHeight * UNIDADES_POR_KM) * 0.5 * t;

    const h = aRadianes(e.CameraDirection);
    const v = aRadianes(e.CameraHeight);
    const d = e.CameraDistance * UNIDADES_POR_KM;
    // Modelo z-arriba a three Y-arriba: (x, y, z) → (x, z, −y).
    const ojo = centro.clone().add(new Vector3(d * Math.cos(v) * Math.cos(h), d * Math.sin(v), -d * Math.cos(v) * Math.sin(h)));

    const ancho = this.renderer.domElement.clientWidth || 1;
    const alto = this.renderer.domElement.clientHeight || 1;
    const vista = vistaOrbital(ojo.length() / UNIDADES_POR_KM, zoomEfectivo(e.Zoom, ancho / alto));
    this.camara.fov = vista.fov;
    if (vista.scale !== 1) ojo.multiplyScalar(vista.scale).sub(centro.clone().multiplyScalar(1 - vista.scale));

    this.camara.position.copy(ojo);
    this.camara.up.set(0, 1, 0);
    this.camara.lookAt(centro);
  }

  private redimensionar(): void {
    const ancho = this.contenedor.clientWidth || 1;
    const alto = this.contenedor.clientHeight || 1;
    this.renderer.setSize(ancho, alto, false);
    this.camara.aspect = ancho / alto;
    this.camara.updateProjectionMatrix();
    this.colocarCamara();
  }

  private instalarEntrada(): void {
    const lienzo = this.renderer.domElement;
    let ultimoX = 0;
    let ultimoY = 0;

    lienzo.addEventListener("pointerdown", (ev) => {
      this.arrastrando = true;
      ultimoX = ev.clientX;
      ultimoY = ev.clientY;
      lienzo.setPointerCapture(ev.pointerId);
    });
    lienzo.addEventListener("pointerup", (ev) => {
      this.arrastrando = false;
      if (lienzo.hasPointerCapture(ev.pointerId)) lienzo.releasePointerCapture(ev.pointerId);
    });
    lienzo.addEventListener("pointercancel", () => {
      this.arrastrando = false;
    });
    lienzo.addEventListener("pointermove", (ev) => {
      if (!this.arrastrando) return;
      const ancho = lienzo.clientWidth || 1;
      const alto = lienzo.clientHeight || 1;
      this.estado.CameraDirection -= ((ev.clientX - ultimoX) / ancho) * ROTATE_DEG;
      this.estado.CameraHeight += ((ev.clientY - ultimoY) / alto) * ROTATE_DEG;
      ultimoX = ev.clientX;
      ultimoY = ev.clientY;
      this.estado.update();
    });
    lienzo.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        this.estado.Zoom *= ev.deltaY < 0 ? WHEEL_ZOOM : 1 / WHEEL_ZOOM;
        this.estado.update();
      },
      { passive: false },
    );
  }

  private animar = (): void => {
    this.animacion = requestAnimationFrame(this.animar);
    this.renderer.render(this.escena, this.camara);
    if (!this.primerFotograma) {
      this.primerFotograma = true;
      performance.mark("earthsim:primer-fotograma");
    }
  };

  dispose(): void {
    cancelAnimationFrame(this.animacion);
    this.quitarOyente();
    this.observador.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
