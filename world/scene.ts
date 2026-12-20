/**
 * scene.ts — composición de la escena, cámara orbital y bucle de dibujo.
 *
 * Frontera con three: aquí y solo aquí se construyen objetos de three; el resto
 * del repo trabaja con el estado y la matemática pura.
 */

import { horizonData } from "../core/physics";
import type { Texture ,
  Points} from "three";
import {
  Color,
  Group,
  Mesh,
  PerspectiveCamera,
  Scene,
  Raycaster,
  type ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { RADIUS_FE, moonLitFraction } from "../core/astro";
import type { Shape } from "../core/world-geometry";
import type { SimState } from "../sim/state";
import {
  loadMap,
  currentTerrain,
  loadDetail,
  loadFine,
  loadRelief,
  paintStyle,
  placeLuminary,
  createAtmosphere,
  createDome,
  createLuminary,
  createGrid,
  createTorus,
  createDiscAtmosphere,
} from "./sky";
import { northDirection, orbitPose, panFlat } from "../core/camera";
import { groundAt } from "../core/local-terrain";
import { utcHours } from "../core/dates";
import { wrapLng } from "../core/world-geometry";
import { DetailPatch } from "./detail-patch";
import { UtcDial } from "./utc-dial";
import { EclipseLine } from "./eclipse-line";
import type { Landscape } from "./landscape";
import { offsetPoint } from "../core/local-terrain";
import { horizonAt } from "../core/atmosphere";
import { airRatio, fallStep, flightStep, fly, JUMP_MPS, soundSpeed, takesOff } from "../core/flight";
import type { AimInfo } from "../core/aim";
import { ChartLayers } from "./chart-layers";
import { isWaterAt } from "./sky";
import { strideRate } from "../core/hero-blend";
import { createSound, isMuted, setMuted } from "./sound";
import { createFlightHud, type FlightHud } from "./flight-hud";
import { DiagramLayers } from "./diagram-layers";
import {
  EYE_HEIGHT_M,
  walkSpeed,
  WALK_FOV,
  WALK_FOV_MIN,
  step,
} from "../core/walker";
import {
  focalFromVerticalFov,
  FOCAL_FRAME_MM,
  FOCAL_MIN_MM,
  FOCAL_FIRST_PERSON_MM,
  FOCAL_BINOCULARS_MM,
  verticalFov,
} from "../core/horizon-view";
import { toRadians, UNITS_PER_KM, orbitalView, effectiveZoom } from "./space";
import { buildGeometry, createMaterial, createRim } from "./surface";

/** Grados girados al arrastrar el ancho completo de la ventana (web: MouseViewRotationIncrement). */
/** Por debajo de estos km por píxel el mapa general ya se ve borroso. */
const DETAIL_KM_PER_PIXEL = 5;
/** Grados por píxel de ratón capturado. */
const MOUSE_DEG = 0.12;
/** Teletransporte: alcance y duración. */
const MAX_WARP_M = 20_000;
const WARP_S = 0.45;

/** Hay un panel o un menú que Esc debe cerrar antes que salir. */
const overlayOpen = () => document.querySelector(".sheet:not([hidden]), .menu-panel:not([hidden])") !== null;

const ROTATE_DEG = 200;
const WHEEL_ZOOM = 1.15;
/** Giro de cámara con el joystick derecho (grados por segundo a fondo). */

interface SurfaceUniforms {
  map: { value: Texture | null };
  sunDir: { value: Vector3 };
  moonDir: { value: Vector3 };
  moonLit: { value: number };
  sunOn: { value: number };
  showShadow: { value: number };
}

export class OrbitalScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;

  private readonly state: SimState;
  private readonly surfaceGroup = new Group();
  private readonly skyGroup = new Group();
  private readonly detail: DetailPatch;
  private readonly utc = new UtcDial(RADIUS_FE);
  private readonly eclipseLine = new EclipseLine(RADIUS_FE);
  /** Paso a pie ya suavizado, como fracción del pedido. */
  private readonly pace = { forward: 0, strafe: 0 };

  private mesh: Mesh | null = null;
  private currentShape: Shape | null = null;
  private reliefKey = "";
  private paintedStyle = "";
  private grid: ReturnType<typeof createGrid> | null = null;
  private dome: ReturnType<typeof createDome> | null = null;
  private atmosphere: Mesh | null = null;
  private rim: Mesh | null = null;
  private underworld: ReturnType<typeof createDome> | null = null;
  private torus: Mesh | null = null;
  private discHalo: Mesh | null = null;
  /** Grosor del terreno de los mundos planos, en km. */
  private readonly sunDirection: Points = createLuminary("sun");
  private readonly moonValue: Points = createLuminary("moon");
  private readonly diagramLayers = new DiagramLayers();
  private readonly chartLayers = new ChartLayers();
  private readonly labelList = new CSS2DRenderer();
  private readonly horizon = document.createElement("canvas");
  private readonly binocularMask = createBinocularMask();
  private readonly beams = document.createElement("div");
  /** Punto de mira del láser, siempre en el centro de la cámara. */
  private readonly reticle = document.createElement("div");
  /** Último objetivo apuntado; lo pinta el retículo y lo recibe el HUD. */
  private lastAim: AimInfo | null = null;
  private aimListener: ((info: AimInfo | null) => void) | null = null;
  /** Tras aterrizar hay que soltar el avance para volver a despegar. */
  private takeoffLocked = false;
  /** Velocidad vertical del salto a pie (m/s). */
  private jumpVy = 0;
  /** Velocidad de vuelo a lo largo de la mirada (m/s); negativa, hacia atrás. */
  private airspeed = 0;
  private readonly flightHud: FlightHud;
  private readonly sound = createSound();
  /** Zancada acumulada: cada π es una pisada. */
  private stride = 0;
  private map: Texture | null = null;
  private surfaceUniforms: SurfaceUniforms | null = null;

  private animationId = 0;
  private firstFrame = false;
  private landscape: Landscape | null = null;
  /** El modo Explorar va en su propio trozo: no retrasa la primera vista. */
  private landscapeClass: typeof Landscape | null = null;
  private landscapeLoading: Promise<void> | null = null;
  private clock = 0;
  /** Zoom dibujado: persigue a `state.Zoom` para que la rueda no dé saltos. */
  private smoothZoom = 1.4;
  private readonly pressedKeys = new Set<string>();
  private readonly keyListeners: Array<(keys: ReadonlySet<string>) => void> = [];
  /** Empuje de la palanca táctil: adelante y lateral, de −1 a 1. */
  private thrust = { forward: 0, strafe: 0 };
  private readonly unsubscribe: () => void;
  private readonly observer: ResizeObserver;

  private kmPerPixel = 1;
  /** Teletransporte en curso: un empujón corto hacia el punto elegido. */
  private warp: { from: { lat: number; lng: number }; bearing: number; distance: number; t: number } | null = null;
  /** Cuándo se capturó el cursor: el doble clic que lo captura no teletransporta. */
  private lockedAt = -Infinity;
  /** Poderes del héroe: los cambia la barra de la interfaz. */
  readonly powers = { laser: false };
  /** Destino del vuelo en curso tras un doble clic. */
  private flight: Partial<Record<"ViewX" | "ViewZ" | "CameraDirection" | "CameraHeight", number>> | null = null;

  constructor(
    private readonly container: HTMLElement,
    state: SimState,
    private readonly options: { onFrame?: (dt: number) => void } = {},
  ) {
    this.state = state;

    this.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    container.append(this.renderer.domElement);

    // Las etiquetas de la carta (glifos, signos, estrellas) son DOM encima del lienzo.
    this.labelList.domElement.style.position = "absolute";
    this.labelList.domElement.style.inset = "0";
    this.labelList.domElement.style.pointerEvents = "none";
    this.labelList.domElement.style.zIndex = "2";
    this.labelList.domElement.className = "chart-labels";
    container.append(this.labelList.domElement);

    // Horizonte geométrico teselado de la vista periscópica, encima del WebGL.
    this.horizon.className = "horizon";
    this.horizon.style.position = "absolute";
    this.horizon.style.inset = "0";
    this.horizon.style.width = "100%";
    this.horizon.style.height = "100%";
    this.horizon.style.pointerEvents = "none";
    this.horizon.style.zIndex = "1";
    this.horizon.hidden = true;
    // En primera persona la mirada sale de abajo y converge en el centro.
    this.beams.className = "eye-beams";
    this.beams.append(document.createElement("i"), document.createElement("i"));
    this.reticle.className = "aim-reticle";
    this.reticle.setAttribute("aria-hidden", "true");
    this.reticle.hidden = true;
    this.beams.hidden = true;
    container.append(this.horizon, this.binocularMask, this.beams, this.reticle);
    this.flightHud = createFlightHud(container);

    this.camera = new PerspectiveCamera(45, 1, 0.5, 2000);
    this.scene.background = new Color("#05070d");
    this.detail = new DetailPatch(
      RADIUS_FE,
      () => (this.mesh?.material as ShaderMaterial | undefined) ?? null,
      () => this.refresh(),
    );
    this.scene.add(this.surfaceGroup, this.skyGroup, this.diagramLayers.group, this.chartLayers.group, this.detail.group, this.utc.group, this.eclipseLine.group);
    this.skyGroup.add(this.sunDirection, this.moonValue);

    void loadMap()
      .then((texture) => {
        this.map = texture;
        if (this.surfaceUniforms) this.surfaceUniforms.map.value = texture;
        this.refresh();
        // La elevación pesa más: llega después y repinta el mismo mapa.
        return loadRelief().then(() => {
          this.refresh();
          // Con la primera vista lista, se adelanta Explorar en un hueco libre.
          const idle = window.requestIdleCallback ?? ((task: () => void) => window.setTimeout(task, 1500));
          idle(() => void this.loadLandscape());
        });
      })
      .catch(() => {
        /* sin mapa queda el material oscuro; el resto de la escena funciona */
      });

    this.unsubscribe = state.on(() => this.refresh());
    this.installInput();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.refresh();
    this.animate();
  }

  /** Repinta si la vista pedida no es la pintada. */
  private restyle(): void {
    const style = this.state.MapStyle;
    // La vista realista es una foto: no espera a la elevación.
    const clouds = this.state.ShowClouds;
    const key = `${style}|${clouds}`;
    if (!this.map || (style !== "real" && !currentTerrain()) || key === this.paintedStyle) return;
    this.paintedStyle = key;
    void paintStyle(style, clouds).then(() => {
      if (this.map) this.map.needsUpdate = true;
      // El minimapa lee el mismo lienzo.
      this.state.update();
    });
  }

  private relief() {
    const terrain = currentTerrain();
    // Con parche de detalle el resto va liso: dos exageraciones no casan.
    const scale = this.detail.active ? 0 : this.state.MapRelief;
    return terrain && scale > 0 ? { terrain, scale } : undefined;
  }

  private reliefNow(): string {
    return this.relief() ? String(this.state.MapRelief) : "";
  }

  private createMesh(forma: Shape): void {
    if (this.mesh) {
      this.surfaceGroup.remove(this.mesh);
      this.mesh.geometry.dispose();
      (this.mesh.material as unknown as { dispose: () => void }).dispose();
    }
    if (this.grid) {
      this.skyGroup.remove(this.grid);
      this.grid.geometry.dispose();
    }
    if (this.dome) {
      this.skyGroup.remove(this.dome);
      this.dome.geometry.dispose();
    }
    if (this.atmosphere) {
      this.skyGroup.remove(this.atmosphere);
      this.atmosphere.geometry.dispose();
      this.atmosphere = null;
    }
    if (this.rim) {
      this.surfaceGroup.remove(this.rim);
      this.rim.geometry.dispose();
      this.rim = null;
    }
    for (const object of [this.underworld, this.torus, this.discHalo]) {
      if (!object) continue;
      this.skyGroup.remove(object);
      object.geometry.dispose();
    }
    this.underworld = null;
    this.torus = null;
    this.discHalo = null;

    const material = createMaterial(this.map);
    this.surfaceUniforms = material.uniforms as unknown as SurfaceUniforms;
    this.reliefKey = this.reliefNow();
    this.mesh = new Mesh(buildGeometry(forma, RADIUS_FE, this.relief()), material);
    this.surfaceGroup.add(this.mesh);

    this.grid = createGrid(forma, RADIUS_FE);
    this.skyGroup.add(this.grid);

    this.dome = createDome();
    this.skyGroup.add(this.dome);

    // El halo atmosférico solo tiene sentido en el globo: es la penumbra real
    // del terminador. En disco y rectángulo el día/noche es del modelo, no del Sol.
    if (forma === "sphere") {
      this.atmosphere = createAtmosphere(RADIUS_FE);
      this.skyGroup.add(this.atmosphere);
    }

    // Grosor del terreno: sin él los mundos planos son una hoja de papel.
    this.rim = createRim(forma, RADIUS_FE);
    if (this.rim) this.surfaceGroup.add(this.rim);

    if (forma === "disc") {
      // Dos cúpulas: la del cielo (arriba) y la inferior, el "infierno".
      this.underworld = createDome("#ff7a4d", 0.16);
      this.skyGroup.add(this.underworld);
      // Toro electromagnético y halo atmosférico del borde.
      this.torus = createTorus(RADIUS_FE * 1.012, 55);
      this.torus.position.y = 0.06;
      this.discHalo = createDiscAtmosphere(RADIUS_FE);
      this.skyGroup.add(this.torus, this.discHalo);
    }

    this.currentShape = forma;
  }

  refresh(): void {
    const e = this.state;
    this.restyle();
    this.utc.show(e.ShowUtc && !e.WalkMode, e.WorldShape, utcHours(e.DateTime));
    this.eclipseLine.show(!e.WalkMode, e.WorldShape, e.DateTime);
    if (e.WalkMode) {
      void loadFine(e.ObserverLat, e.ObserverLong).then((added) => {
        if (added) this.refresh();
      });
      void loadDetail(e.ObserverLat, e.ObserverLong).then((added) => {
        if (added) this.refresh();
      });
    }
    if (this.currentShape !== e.WorldShape) this.createMesh(e.WorldShape);
    else if (this.mesh && this.reliefKey !== this.reliefNow()) {
      this.reliefKey = this.reliefNow();
      this.mesh.geometry.dispose();
      this.mesh.geometry = buildGeometry(e.WorldShape, RADIUS_FE, this.relief());
    }

    const u = this.surfaceUniforms;
    if (u) {
      const sub = e.derived.SunSubPoint as { lat: number; lng: number };
      const moonSub = e.derived.MoonSubPoint as { lat: number; lng: number };
      const sunLat = toRadians(sub.lat);
      const sunLng = toRadians(sub.lng);
      const moonLat = toRadians(moonSub.lat);
      const moonLng = toRadians(moonSub.lng);
      // Dirección en el marco fijo a la Tierra (x,y,z del modelo): el shader
      // calcula la normal desde la UV con esas mismas coordenadas.
      u.sunDir.value.set(Math.cos(sunLat) * Math.cos(sunLng), Math.cos(sunLat) * Math.sin(sunLng), Math.sin(sunLat));
      u.moonDir.value.set(Math.cos(moonLat) * Math.cos(moonLng), Math.cos(moonLat) * Math.sin(moonLng), Math.sin(moonLat));
      u.moonLit.value = moonLitFraction(
        e.derived.MoonCelestCoord as unknown as [number, number, number],
        e.derived.SunCelestCoord as unknown as [number, number, number],
      );
      u.sunOn.value = e.ShowSun ? 1 : 0;
      u.showShadow.value = e.ShowShadow ? 1 : 0;
      if (this.map) u.map.value = this.map;

      if (this.atmosphere) {
        const halo = this.atmosphere.material as unknown as { uniforms: { sunDir: { value: Vector3 } } };
        // El halo va en coordenadas de escena: el mismo giro modelo → three.
        halo.uniforms.sunDir.value.set(
          Math.cos(sunLat) * Math.cos(sunLng),
          Math.sin(sunLat),
          -Math.cos(sunLat) * Math.sin(sunLng),
        );
      }
    }

    if (this.grid) this.grid.visible = e.ShowFeGrid;
    if (this.dome) {
      // Una sola cúpula general, y solo para el disco: en el globo no hay domo
      // y en el rectángulo el cielo es el plano de arriba.
      this.dome.visible = e.ShowDomeGrid && e.WorldShape === "disc";
      const radius = e.DomeSize * RADIUS_FE * UNITS_PER_KM;
      const height = e.DomeHeight * UNITS_PER_KM;
      this.dome.scale.set(radius, height, radius);
    }
    if (this.underworld) {
      const radius = e.DomeSize * RADIUS_FE * UNITS_PER_KM;
      const height = e.DomeHeight * UNITS_PER_KM;
      this.underworld.visible = e.ShowDomeGrid && e.WorldShape === "disc";
      this.underworld.scale.set(radius, -height, radius);
    }
    if (this.discHalo) this.discHalo.visible = e.WorldShape === "disc";
    if (this.torus) {
      this.torus.visible = e.WorldShape === "disc";
      const radius = e.DomeSize * RADIUS_FE * UNITS_PER_KM;
      this.torus.scale.setScalar(radius / (RADIUS_FE * UNITS_PER_KM));
    }

    this.diagramLayers.refresh(e);
    this.chartLayers.refresh(e);

    placeLuminary(this.sunDirection, e.derived.SunScenePos as number[]);
    this.sunDirection.visible = e.ShowSun;
    placeLuminary(this.moonValue, e.derived.MoonScenePos as number[]);
    this.moonValue.visible = e.ShowMoon;

    // A pie: escena aparte, en metros; la misma con o sin prismáticos.
    this.horizon.hidden = !e.WalkMode;
    this.beams.hidden = !(e.WalkMode && e.HorizonMode && this.powers.laser);
    this.binocularMask.toggleAttribute("hidden", !(e.WalkMode && e.HorizonMode && e.FocalMm >= FOCAL_FRAME_MM));
    // Las etiquetas de la carta son de la vista orbital.
    this.labelList.domElement.hidden = e.WalkMode;
    if (!e.WalkMode) {
      // Al salir se suelta el cursor y se guarda el láser.
      if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
      this.powers.laser = false;
      this.warp = null;
      this.reticle.hidden = true;
      this.jumpVy = 0;
      this.airspeed = 0;
      this.flightHud.show(0, 0);
      this.flightHud.veil(0);
      this.sound.silence();
    }
    if (e.WalkMode) {
      if (!this.landscapeClass) {
        // Aún no ha llegado: al cargarse se repinta y entra.
        void this.loadLandscape().then(() => {
          if (this.state.WalkMode && this.landscapeClass) this.refresh();
        });
      } else {
        if (!this.landscape) {
          this.landscape = new this.landscapeClass(e, this.renderer);
          this.landscape.resize(this.renderer.domElement.clientWidth || 1, this.renderer.domElement.clientHeight || 1);
          this.landscape.setAimListener((info) => {
            this.lastAim = info;
            this.aimListener?.(info);
          });
        }
        this.landscape.laserOn = this.powers.laser;
        this.landscape.refresh();
      }
    } else if (this.landscape) {
      this.landscape.dispose();
      this.landscape = null;
      this.lastAim = null;
      this.aimListener?.(null);
    }

    this.placeCamera();
    this.updateDetail();
  }

  private placeCamera(): void {
    const e = this.state;
    const width = this.renderer.domElement.clientWidth || 1;
    const high = this.renderer.domElement.clientHeight || 1;
    const distance = e.CameraDistance;
    const view = orbitalView(distance, effectiveZoom(this.smoothZoom, width / high));
    this.camera.fov = view.fov;

    // Modelo z-arriba a three Y-arriba: (x, y, z) → (x, z, −y).
    // En los mapas planos el zoom se quedaría parado en el radio: se acorta la distancia.
    const nearer = e.WorldShape !== "sphere" && this.smoothZoom > 8 ? 8 / this.smoothZoom : 1;
    const pose = orbitPose({
      shape: e.WorldShape,
      radius: RADIUS_FE,
      direction: e.CameraDirection,
      height: e.CameraHeight,
      distance: distance * view.scale * nearer,
      viewX: e.ViewX,
      viewZ: e.ViewZ,
      tilt: e.ViewTilt,
      twist: e.ViewTwist,
    });
    this.camera.position.set(...pose.eye).multiplyScalar(UNITS_PER_KM);
    this.camera.up.set(...pose.up);
    this.camera.lookAt(new Vector3(...pose.target).multiplyScalar(UNITS_PER_KM));
    // Mirar sin moverse: se vuelve la cámara, no la órbita.
    this.camera.rotateY(toRadians(e.LookYaw));
    this.camera.rotateX(toRadians(e.LookPitch));
    // Sin esto el fov cambia pero se sigue dibujando con la proyección anterior.
    this.camera.updateProjectionMatrix();
    /** Km del mundo que caben en un píxel, a la distancia de lo mirado. */
    const gap = Math.hypot(pose.eye[0] - pose.target[0], pose.eye[1] - pose.target[1], pose.eye[2] - pose.target[2]);
    this.kmPerPixel = (2 * gap * Math.tan(toRadians(view.fov) / 2)) / high;
    // Muy cerca, el plano de recorte tiene que acercarse también.
    this.camera.near = Math.min(0.5, gap * UNITS_PER_KM * 0.15);
    this.camera.updateProjectionMatrix();
  }

  /** El punto del centro de la pantalla en la vista orbital. */
  private centre(): { lat: number; lng: number } {
    const e = this.state;
    if (e.WorldShape === "rect") return { lat: (e.ViewX * -180) / RADIUS_FE, lng: (-e.ViewZ * 180) / RADIUS_FE };
    if (e.WorldShape === "disc") {
      return { lat: 90 - (Math.hypot(e.ViewX, e.ViewZ) * 180) / RADIUS_FE, lng: Math.atan2(-e.ViewZ, e.ViewX) / toRadians(1) };
    }
    return { lat: e.CameraHeight, lng: e.CameraDirection };
  }

  /**
   * Lo que enseña la barra de la cámara. En órbita la altura es la equivalente:
   * desde la que una cámara de 30° vería lo mismo (la cámara real no se mueve, se
   * estrecha su ángulo).
   */
  cameraInfo(): { lat: number; lng: number; altitude: number; surface: number; metersPerPixel: number; at?: number } {
    const e = this.state;
    const high = this.renderer.domElement.clientHeight || 1;
    const at = e.WalkMode ? { lat: e.ObserverLat, lng: e.ObserverLong } : this.centre();
    const where = { lat: at.lat, lng: wrapLng(at.lng) };
    const terrain = currentTerrain();
    const surface = terrain ? Math.max(groundAt(terrain, where.lat, where.lng).height, 0) : 0;
    if (e.WalkMode) {
      const horizon = horizonData(e.Pressure, e.Temperature, Math.max(e.WalkAltitude, 1.7)).distance;
      const fov = e.HorizonMode ? verticalFov(e.FocalMm, this.renderer.domElement.clientWidth / high) : e.WalkFov;
      return { ...where, altitude: e.WalkAltitude, surface, metersPerPixel: (2 * horizon * Math.tan(toRadians(fov) / 2)) / high, at: horizon };
    }
    // El globo del modelo mide π veces la Tierra.
    const metersPerPixel = (e.WorldShape === "sphere" ? this.kmPerPixel / Math.PI : this.kmPerPixel) * 1000;
    return { ...where, altitude: (metersPerPixel * high) / (2 * Math.tan(toRadians(15))), surface, metersPerPixel };
  }

  /** Pide o retira el parche de detalle según lo cerca que se esté. */
  private updateDetail(): void {
    const e = this.state;
    // El globo del modelo mide π veces la Tierra: las teselas van en km reales.
    const km = e.WorldShape === "sphere" ? this.kmPerPixel / Math.PI : this.kmPerPixel;
    if (e.WalkMode || !currentTerrain() || km > DETAIL_KM_PER_PIXEL) {
      this.detail.clear();
    } else {
      const { lat, lng } = this.centre();
      const { clientWidth, clientHeight } = this.renderer.domElement;
      // El parche (5 teselas, 1280 px) tiene que llenar la ventana: en las
      // pantallas grandes se pide un punto más basto.
      const cover = km * Math.SQRT2 * Math.max(1, Math.max(clientWidth, clientHeight) / (5 * 256));
      this.detail.request({ lat, lng: wrapLng(lng), km: cover, shape: e.WorldShape, style: e.MapStyle, relief: e.MapRelief });
    }
    // De cerca, domos y halos estorban: la cámara queda dentro de ellos.
    const close = this.detail.active;
    for (const group of [this.skyGroup, this.diagramLayers.group, this.chartLayers.group]) group.visible = !close;
  }

  /** Desplaza el mapa (o gira el globo) para que siga al puntero `dx`, `dy` píxeles. */
  private drag(dx: number, dy: number): void {
    const e = this.state;
    const km = this.kmPerPixel;
    if (e.WorldShape !== "sphere") {
      const moved = panFlat(e.CameraDirection, e.CameraHeight, dx * km, dy * km);
      e.ViewX += moved.x;
      e.ViewZ += moved.z;
      return;
    }
    const degreesPerPixel = km / RADIUS_FE / toRadians(1);
    const t = toRadians(e.ViewTwist);
    const x = dx * Math.cos(t) - dy * Math.sin(t);
    const y = dx * Math.sin(t) + dy * Math.cos(t);
    e.CameraDirection -= (x * degreesPerPixel) / Math.max(Math.cos(toRadians(e.CameraHeight)), 0.2);
    e.CameraHeight += y * degreesPerPixel;
  }

  /** Shift: inclinar y rotar alrededor de lo mirado. */
  private tilt(dx: number, dy: number): void {
    const e = this.state;
    const width = this.renderer.domElement.clientWidth || 1;
    const high = this.renderer.domElement.clientHeight || 1;
    if (e.WorldShape === "sphere") {
      e.ViewTwist += (dx / width) * ROTATE_DEG;
      e.ViewTilt -= (dy / high) * ROTATE_DEG * 0.6;
    } else {
      e.CameraDirection -= (dx / width) * ROTATE_DEG;
      e.CameraHeight += (dy / high) * ROTATE_DEG;
    }
  }

  /**
   * Arrastre corriente: girar la vista. En el globo eso es girarlo; en los
   * mapas planos, orbitar. Desplazar la superficie queda para Ctrl.
   */
  private orbit(dx: number, dy: number): void {
    if (this.state.WorldShape === "sphere") this.drag(dx, dy);
    else this.tilt(dx, dy);
  }

  /** Norte arriba, sin tocar lo que se mira. */
  northUp(): void {
    const e = this.state;
    if (e.WorldShape !== "sphere") e.CameraDirection = northDirection(e.WorldShape, e.ViewX, e.ViewZ);
    e.ViewTwist = 0;
    e.LookYaw = 0;
    e.update();
  }

  /** Vuelve a la vista de partida. */
  home(): void {
    const e = this.state;
    e.resetView();
    Object.assign(e, { CameraDirection: 30, CameraHeight: 25, Zoom: 1.4 });
    this.flight = null;
    e.update();
  }

  /** Vuela hasta el punto del mapa que está bajo el puntero. */
  private flyTo(clientX: number, clientY: number): void {
    if (!this.mesh) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    const hit = ray.intersectObject(this.mesh)[0];
    if (!hit) return;
    const p = hit.point.clone().divideScalar(UNITS_PER_KM);
    const e = this.state;
    if (e.WorldShape === "sphere") {
      const direction = Math.atan2(-p.z, p.x) / toRadians(1);
      // Por el camino corto.
      const turn = ((direction - e.CameraDirection + 540) % 360) - 180;
      this.flight = { CameraDirection: e.CameraDirection + turn, CameraHeight: Math.asin(p.y / p.length()) / toRadians(1) };
    } else this.flight = { ViewX: p.x, ViewZ: p.z };
  }

  /** Suelta al personaje en el punto del mapa bajo el puntero. */
  dropWalker(clientX: number, clientY: number): void {
    if (!this.mesh) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    const hit = ray.intersectObject(this.mesh)[0];
    if (!hit) return;
    const p = hit.point;
    const e = this.state;
    // Inversa de la proyección de cada forma (modelo x = X, y = −Z).
    const x = p.x / UNITS_PER_KM;
    const y = -p.z / UNITS_PER_KM;
    if (e.WorldShape === "sphere") e.explore(Math.asin(p.y / p.length()) / toRadians(1), Math.atan2(y, x) / toRadians(1));
    else if (e.WorldShape === "rect") e.explore((-x * 180) / RADIUS_FE, (y * 180) / RADIUS_FE);
    else e.explore(90 - (Math.hypot(x, y) * 180) / RADIUS_FE, Math.atan2(y, x) / toRadians(1));
  }

  /** Avanza el vuelo y las flechas mantenidas. */
  private steerCamera(dt: number): void {
    const e = this.state;
    if (e.WalkMode) {
      this.flight = null;
      return;
    }
    if (this.flight) {
      const k = Math.min(1, dt * 6);
      let left = 0;
      for (const [key, goal] of Object.entries(this.flight) as Array<["ViewX" | "ViewZ" | "CameraDirection" | "CameraHeight", number]>) {
        e[key] += (goal - e[key]) * k;
        left = Math.max(left, Math.abs(goal - e[key]) / (key.startsWith("View") ? RADIUS_FE / 90 : 1));
      }
      if (left < 0.05) this.flight = null;
      e.update();
      return;
    }
    const t = this.pressedKeys;
    // En órbita, subir la cámara es alejarse.
    const rise = (t.has("PageUp") || t.has("Minus") ? 1 : 0) - (t.has("PageDown") || t.has("Plus") ? 1 : 0);
    if (rise !== 0) this.zoomBy(Math.exp(-rise * dt * 1.6));
    const x = (t.has("ArrowRight") ? 1 : 0) - (t.has("ArrowLeft") ? 1 : 0);
    const y = (t.has("ArrowDown") ? 1 : 0) - (t.has("ArrowUp") ? 1 : 0);
    if (x === 0 && y === 0) return;
    const step = (this.renderer.domElement.clientHeight || 1) * 0.6 * dt;
    // La flecha mueve la cámara; arrastrar mueve el mapa: van al revés.
    if (t.has("ControlLeft") || t.has("ControlRight") || t.has("MetaLeft")) this.drag(-x * step, -y * step);
    else if (t.has("ShiftLeft") || t.has("ShiftRight")) this.tilt(x * step, y * step);
    else this.orbit(-x * step, -y * step);
    e.update();
  }

  private resize(): void {
    const width = this.container.clientWidth || 1;
    const high = this.container.clientHeight || 1;
    // Con estilo: sin él, en pantallas densas el lienzo se vería al doble.
    this.renderer.setSize(width, high);
    this.labelList.setSize(width, high);
    this.camera.aspect = width / high;
    this.camera.updateProjectionMatrix();
    this.landscape?.resize(width, high);
    this.placeCamera();
  }

  /** Tecla o botón en pantalla mantenidos. */
  press(code: string, down: boolean): void {
    if (down) this.pressedKeys.add(code);
    else this.pressedKeys.delete(code);
    this.tellKeys();
  }

  onKeys(listener: (keys: ReadonlySet<string>) => void): void {
    this.keyListeners.push(listener);
  }

  /** Recibe el objetivo apuntado por el láser (o null si está apagado). */
  onAim(listener: (info: AimInfo | null) => void): void {
    this.aimListener = listener;
  }

  private tellKeys(): void {
    for (const listener of this.keyListeners) listener(this.pressedKeys);
  }

  push(forward: number, strafe: number): void {
    this.thrust = { forward, strafe };
  }

  /** Focal equivalente (mm, 35 mm) de la vista actual: indicador de zoom. */
  zoomMm(): number {
    const e = this.state;
    const width = this.renderer.domElement.clientWidth || 1;
    const high = this.renderer.domElement.clientHeight || 1;
    const aspect = width / high;
    if (e.WalkMode) return e.HorizonMode ? e.FocalMm : focalFromVerticalFov(e.WalkFov, aspect);
    const view = orbitalView(e.CameraDistance, effectiveZoom(e.Zoom, aspect));
    return focalFromVerticalFov(view.fov, aspect);
  }

  /** Acción del héroe: salta si está en el suelo; si ya está en el aire, despega y vuela. */
  triggerAction(): void {
    const e = this.state;
    if (!e.WalkMode) return;
    if (e.HeroPhase === "walk") {
      e.HeroPhase = "jump";
      this.jumpVy = JUMP_MPS;
      e.update();
    } else if (e.HeroPhase === "jump") {
      e.HeroPhase = "fly";
      this.jumpVy = 0;
      this.airspeed = 12;
      e.update();
    }
  }

  toggleLaser(): void {
    this.powers.laser = !this.powers.laser;
    this.state.update();
  }

  /** Prismáticos: desde la tercera persona se mira al horizonte, y vuelta. */
  toggleBinoculars(): void {
    const e = this.state;
    if (e.HorizonMode && e.FocalMm >= FOCAL_FRAME_MM) {
      e.HorizonMode = false;
      e.WalkFov = WALK_FOV;
      e.WalkPitch = 0;
    } else {
      e.HorizonMode = true;
      e.FocalMm = FOCAL_BINOCULARS_MM;
      // La mirada va a la caída del horizonte; en los planos, a la altura del ojo.
      e.WalkPitch =
        e.WorldShape === "sphere" ? -horizonAt(e.WalkAltitude, e.Refraction, e.Pressure, e.Temperature).refracted : 0;
    }
    e.update();
  }

  private captureMouse(): void {
    const canvasHost = this.renderer.domElement;
    if (document.pointerLockElement === canvasHost || !window.matchMedia("(pointer: fine)").matches) return;
    // Tras soltarlo, el navegador lo niega un instante: se volverá a pedir al clic.
    void Promise.resolve(canvasHost.requestPointerLock()).catch(() => {});
  }

  /** Lleva al héroe al suelo que está bajo ese punto de la pantalla (−1..1). */
  private teleport(x: number, y: number): void {
    const hit = this.landscape?.pick(x, y);
    if (!hit || hit.distance > MAX_WARP_M || this.warp) return;
    const from = { lat: this.state.ObserverLat, lng: this.state.ObserverLong };
    this.warp = { from, bearing: hit.bearing, distance: hit.distance, t: 0 };
  }

  private advanceWarp(dt: number): void {
    const w = this.warp;
    if (!w || !this.landscape) return;
    w.t = Math.min(1, w.t + dt / WARP_S);
    const eased = w.t * w.t * (3 - 2 * w.t);
    const p = offsetPoint(w.from.lat, w.from.lng, w.bearing, w.distance * eased);
    const e = this.state;
    e.ObserverLat = p.lat;
    e.ObserverLong = p.lng;
    this.landscape.kick = Math.sin(Math.PI * w.t);
    if (w.t >= 1) {
      this.warp = null;
      this.airspeed = 0;
      if (e.HeroPhase === "jump") {
        e.HeroPhase = "walk";
        e.WalkAltitude = EYE_HEIGHT_M;
        this.jumpVy = 0;
      }
    }
    e.update();
  }

  /** La rueda, el pellizco o los botones +/−: telescopio a pie, zoom orbital en el resto. */
  zoomBy(factor: number): void {
    const e = this.state;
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
        e.FocalMm = FOCAL_FIRST_PERSON_MM;
      } else e.WalkFov = fov;
    } else {
      e.Zoom *= factor;
    }
    e.update();
  }

  private installInput(): void {
    const canvasHost = this.renderer.domElement;
    /** Punteros apoyados: uno arrastra, dos pellizcan. */
    const pointers = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };

    // Ctrl + clic no abre menú: sirve para desplazar el mapa.
    canvasHost.addEventListener("contextmenu", (ev) => ev.preventDefault());
    const locked = () => document.pointerLockElement === canvasHost;
    let pointerKind = "mouse";
    canvasHost.addEventListener("dblclick", (ev) => {
      if (!this.state.WalkMode) this.flyTo(ev.clientX, ev.clientY);
      // Con el cursor capturado manda la mira. El doble toque se mide aparte.
      else if (locked() && performance.now() - this.lockedAt > 600) this.teleport(0, 0);
    });
    // Doble toque con el dedo: a donde se toca. No todos los móviles avisan con `dblclick`.
    let tap = { time: -Infinity, x: 0, y: 0 };
    let down = { x: 0, y: 0 };
    canvasHost.addEventListener("pointerup", (ev) => {
      if (!this.state.WalkMode || ev.pointerType === "mouse") return;
      if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 10) return;
      const now = performance.now();
      if (now - tap.time < 350 && Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) < 40) {
        const r = canvasHost.getBoundingClientRect();
        this.teleport(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2);
        tap = { time: -Infinity, x: 0, y: 0 };
      } else tap = { time: now, x: ev.clientX, y: ev.clientY };
    });
    // A pie, como en un videojuego: un clic captura el cursor y el ratón es la cámara.
    canvasHost.addEventListener("click", () => {
      if (this.state.WalkMode && pointerKind === "mouse") this.captureMouse();
    });
    document.addEventListener("mousemove", (ev) => {
      if (!locked() || !this.state.WalkMode || !this.landscape) return;
      // Con zoom, el mismo gesto gira menos.
      const degrees = MOUSE_DEG * (this.landscape.camera.fov / WALK_FOV);
      this.state.WalkHeading += ev.movementX * degrees;
      this.state.WalkPitch -= ev.movementY * degrees;
      this.state.update();
    });
    // El navegador se queda con Esc mientras el cursor está capturado: soltarlo es salir.
    document.addEventListener("pointerlockchange", () => {
      if (locked()) {
        this.lockedAt = performance.now();
        return;
      }
      // Cambiar de ventana también suelta el cursor, y eso no es salir.
      window.setTimeout(() => {
        if (this.state.WalkMode && document.hasFocus() && !overlayOpen()) this.state.leaveExplore();
      }, 60);
    });
    const twist = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? { angle: Math.atan2(b.y - a.y, b.x - a.x), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } : null;
    };
    canvasHost.addEventListener("pointerdown", (ev) => {
      if (this.state.WalkMode) this.sound.unlock();
      this.flight = null;
      pointerKind = ev.pointerType;
      down = { x: ev.clientX, y: ev.clientY };
      if (locked()) return;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      canvasHost.setPointerCapture(ev.pointerId);
    });
    const release = (ev: PointerEvent) => {
      pointers.delete(ev.pointerId);
      if (canvasHost.hasPointerCapture(ev.pointerId)) canvasHost.releasePointerCapture(ev.pointerId);
    };
    canvasHost.addEventListener("pointerup", release);
    canvasHost.addEventListener("pointercancel", release);
    canvasHost.addEventListener("pointermove", (ev) => {
      const previous = pointers.get(ev.pointerId);
      if (!previous) return;
      const before = spread();
      const was = twist();
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pointers.size > 1) {
        const after = spread();
        if (before > 0 && after > 0) this.zoomBy(after / before);
        const is = twist();
        if (was && is && !this.state.WalkMode) {
          // Dos dedos: girar rota y arrastrar arriba o abajo inclina.
          const turned = Math.atan2(Math.sin(is.angle - was.angle), Math.cos(is.angle - was.angle)) / toRadians(1);
          const rotate = (turned / ROTATE_DEG) * (canvasHost.clientWidth || 1);
          if (this.state.WorldShape === "sphere") this.tilt(rotate, is.middle.y - was.middle.y);
          else {
            // En los mapas planos, dos dedos desplazan; girarlos rota.
            this.tilt(rotate, 0);
            this.drag(is.middle.x - was.middle.x, is.middle.y - was.middle.y);
          }
          this.state.update();
        }
        return;
      }
      const width = canvasHost.clientWidth || 1;
      const high = canvasHost.clientHeight || 1;
      const dx = ev.clientX - previous.x;
      const dy = ev.clientY - previous.y;
      if (this.state.HorizonMode && this.landscape) {
        // Con telescopio el arrastre gira lo que abarca la vista, no 200°.
        const verticalSpan = this.landscape.camera.fov;
        this.state.WalkHeading += (dx / high) * verticalSpan;
        this.state.WalkPitch -= (dy / high) * verticalSpan;
      } else if (this.state.WalkMode) {
        // Ratón = cámara: arrastrar a la derecha mira a la derecha (360°) y
        // arrastrar hacia arriba levanta la vista. El láser va al centro.
        this.state.WalkHeading += (dx / width) * ROTATE_DEG;
        this.state.WalkPitch -= (dy / high) * ROTATE_DEG * 0.6;
      } else if (ev.ctrlKey || ev.metaKey) this.drag(dx, dy);
      else if (ev.shiftKey) this.tilt(dx, dy);
      else this.orbit(dx, dy);
      this.state.update();
    });

    // Rueda en toda la ventana: con el puntero sobre el HUD o la lectura
    // también hace zoom, salvo dentro de un control o del panel de la carta.
    window.addEventListener(
      "wheel",
      (ev) => {
        const goal = ev.target as HTMLElement | null;
        if (goal?.closest("input, select, textarea, .sheet, .menu-panel, .horizon-panel")) return;
        ev.preventDefault();
        // A pie la rueda es el telescopio (campo de visión), no el zoom orbital.
        const step = this.state.WalkMode ? 1.12 : WHEEL_ZOOM;
        this.zoomBy(ev.deltaY < 0 ? step : 1 / step);
      },
      { passive: false },
    );

    const onKeyDown = (ev: KeyboardEvent) => {
      // Un control enfocado ya se ha quedado con la tecla.
      if (
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLSelectElement ||
        ev.target instanceof HTMLTextAreaElement ||
        ev.defaultPrevented
      ) {
        return;
      }
      const plain = !ev.ctrlKey && !ev.metaKey && !ev.altKey;
      // E entra a Explorar; Esc sale (si no hay un panel abierto que cerrar antes).
      if (ev.code === "KeyE" && !ev.repeat && plain && !this.state.WalkMode) {
        ev.preventDefault();
        this.state.explore();
        this.captureMouse();
        return;
      }
      if (ev.code === "Escape" && this.state.WalkMode && !overlayOpen()) {
        this.state.leaveExplore();
        return;
      }
      if (this.state.WalkMode) this.sound.unlock();
      if (ev.code === "KeyM" && !ev.repeat && plain && this.state.WalkMode) setMuted(!isMuted());
      if (ev.code === "KeyL" && !ev.repeat && plain && this.state.WalkMode) this.toggleLaser();
      if (ev.code === "KeyB" && !ev.repeat && plain && this.state.WalkMode) this.toggleBinoculars();
      // `+` y `−` cambian de tecla con el teclado: se reconocen por lo que escriben.
      this.pressedKeys.add(ev.key === "+" ? "Plus" : ev.key === "-" ? "Minus" : ev.code);
      if (ev.code === "PageUp" || ev.code === "PageDown") ev.preventDefault();
      if (!this.state.WalkMode && plain) {
        if (ev.code === "KeyN") this.northUp();
        if (ev.code === "KeyR") this.home();
      }
      if (!this.state.WalkMode && ev.code.startsWith("Arrow")) ev.preventDefault();
      // V: tercera o primera persona.
      if (ev.code === "KeyV" && !ev.repeat && this.state.WalkMode) {
        this.state.HorizonMode = !this.state.HorizonMode;
        this.state.FocalMm = FOCAL_FIRST_PERSON_MM;
        this.state.WalkFov = WALK_FOV;
        this.state.update();
      }
      // Espacio: saltar en el suelo y, en el aire, despegar y volar. No
      // desplaza la página ni vuelve a disparar al mantener pulsado.
      if (ev.code === "Space" && this.state.WalkMode) {
        ev.preventDefault();
        if (!ev.repeat) this.triggerAction();
      }
      this.tellKeys();
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      if (ev.code === "Space" && this.state.WalkMode) ev.preventDefault();
      this.press(ev.key === "+" ? "Plus" : ev.key === "-" ? "Minus" : ev.code, false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", () => {
      this.pressedKeys.clear();
      this.tellKeys();
    });
  }

  private animate = (): void => {
    this.animationId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = this.clock ? Math.min((now - this.clock) / 1000, 0.1) : 0;
    this.clock = now;
    this.options.onFrame?.(dt);
    const goal = this.state.Zoom;
    this.smoothZoom += (goal - this.smoothZoom) * Math.min(1, dt * 9);
    if (Math.abs(goal - this.smoothZoom) > 0.001) this.placeCamera();

    // `moveWalker` avisa a los suscriptores, que pueden salir del modo.
    if (this.warp) this.advanceWarp(dt);
    else if (this.landscape) this.moveWalker(dt);
    this.steerCamera(dt);
    if (this.landscape) {
      const e = this.state;
      const phase = e.HeroPhase;
      const turbo = this.pressedKeys.has("ShiftLeft") || this.pressedKeys.has("ShiftRight");
      const horizontal = Math.hypot(this.pace.forward, this.pace.strafe);
      this.landscape.animate(dt, {
        airborne: phase !== "walk",
        soaring: phase === "fly" && this.airspeed > 8,
        speed: this.airspeed,
        phase,
        move: phase === "walk" ? Math.min(1, horizontal) : 0,
        vy: this.jumpVy,
        turbo,
        forward: this.pace.forward,
        strafe: this.pace.strafe,
      });
      this.updateAimOverlay();
      this.landscape.renderScene(this.renderer);
      this.flightHud.veil(this.landscape.veil);
      this.playSounds(dt, Math.min(1, horizontal), turbo);
      const width = this.renderer.domElement.clientWidth || 1;
      const high = this.renderer.domElement.clientHeight || 1;
      this.landscape.drawLines(this.horizon, width, high, Math.min(window.devicePixelRatio, 2));
    } else {
      this.reticle.hidden = true;
      this.renderer.render(this.scene, this.camera);
      this.utc.face(this.camera.position);
      this.labelList.render(this.scene, this.camera);
      this.chartLayers.updateCamera(this.camera, this.renderer.domElement.clientHeight || 1);
    }

    if (this.torus && this.torus.visible) {
      this.torus.rotation.z += dt * 0.12;
      const material = this.torus.material as unknown as { opacity: number };
      material.opacity = 0.55 + 0.2 * Math.sin(now * 0.002);
    }

    if (!this.firstFrame) {
      this.firstFrame = true;
      performance.mark("earthsim:first-frame");
    }
  };

  /** Retículo del láser en pantalla y, en primera persona, los dos haces
   *  desde los ojos hasta él. */
  private playSounds(dt: number, move: number, turbo: boolean): void {
    const e = this.state;
    const water = isWaterAt(e.ObserverLat, e.ObserverLong);
    this.sound.update({
      speed: Math.abs(this.airspeed),
      altitude: e.WalkAltitude,
      airRatio: airRatio(e.WalkAltitude),
      water,
      laser: this.powers.laser,
    });
    if (e.HeroPhase !== "walk" || move < 0.1) {
      this.stride = 0;
      return;
    }
    const before = this.stride;
    this.stride += dt * strideRate(turbo) * move;
    if (Math.floor(before / Math.PI + 0.5) !== Math.floor(this.stride / Math.PI + 0.5)) this.sound.step(water);
  }

  private loadLandscape(): Promise<void> {
    this.landscapeLoading ??= import("./landscape").then(
      (module) => {
        this.landscapeClass = module.Landscape;
      },
      () => {
        // Sin red: se vuelve a intentar la próxima vez.
        this.landscapeLoading = null;
      },
    );
    return this.landscapeLoading;
  }

  private updateAimOverlay(): void {
    const e = this.state;
    const canvasHost = this.renderer.domElement;
    const width = canvasHost.clientWidth || 1;
    const high = canvasHost.clientHeight || 1;
    this.reticle.hidden = !e.WalkMode;
    this.reticle.classList.toggle("idle", !this.powers.laser);
    if (!e.WalkMode || !this.powers.laser) return;
    // El retículo vive en el centro de la cámara (CSS lo centra); el láser y la
    // vista van siempre rectos hacia él.
    this.reticle.classList.toggle("lock", this.lastAim?.kind === "target");
    this.reticle.classList.toggle("sky", this.lastAim?.kind === "sky");
    if (!e.HorizonMode || !this.landscape) return;
    // En primera persona los haces salen de los ojos del observador (cámara de
    // la escena a pie, no la orbital) y convergen en el retículo.
    const cx = width / 2;
    const cy = high / 2;
    const origins = this.landscape.eyeBeams(width, high, cx, cy);
    origins.forEach((origin, i) => {
      const beam = this.beams.children[i] as HTMLElement | undefined;
      if (!beam) return;
      beam.style.left = `${origin.x}px`;
      beam.style.top = `${origin.y}px`;
      // El haz mide justo lo que hay del ojo al centro de la cámara: no se pasa.
      beam.style.width = `${Math.max(8, Math.hypot(cx - origin.x, cy - origin.y))}px`;
      beam.style.transform = `rotate(${origin.angle}deg)`;
    });
  }

  /**
   * Mandos del héroe: WASD/flechas o palanca izquierda para moverse (relativo a
   * la cámara), ratón o joystick derecho para girar la cámara 360°, Espacio
   * para saltar y, ya en el aire, despegar; Mayús es el turbo (avanzando con
   * él también se despega). Fases: `walk` (2D en el suelo), `jump` (parábola)
   * y `fly` (vuelo libre 3D hacia donde mira la cámara, hasta 100 km).
   */
  private moveWalker(dt: number): void {
    if (dt <= 0) return;
    const e = this.state;
    const t = this.pressedKeys;
    const axis = (plus: string[], minus: string[]) => (plus.some((k) => t.has(k)) ? 1 : 0) - (minus.some((k) => t.has(k)) ? 1 : 0);
    const turbo = t.has("ShiftLeft") || t.has("ShiftRight");
    const goal = {
      forward: Math.max(-1, Math.min(1, axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]) + this.thrust.forward)),
      strafe: Math.max(-1, Math.min(1, axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]) + this.thrust.strafe)),
    };
    const blend = Math.min(1, dt * 8);
    for (const side of ["forward", "strafe"] as const) {
      this.pace[side] += (goal[side] - this.pace[side]) * blend;
      if (Math.abs(this.pace[side]) < 0.02 && goal[side] === 0) this.pace[side] = 0;
    }
    const { forward, strafe } = this.pace;
    const before = {
      phase: e.HeroPhase,
      altitude: e.WalkAltitude,
      heading: e.WalkHeading,
    };

    // Tras aterrizar hay que soltar el avance para volver a despegar con turbo.
    if (e.HeroPhase === "walk" && forward <= 0.05) this.takeoffLocked = false;

    let speed = walkSpeed(e.WalkAltitude, e.HeroPhase === "walk" ? turbo : false);
    let ahead = forward;
    if (e.HeroPhase === "walk") {
      if (!this.takeoffLocked && takesOff(e.WalkAltitude, e.WalkPitch, forward, turbo)) {
        // Despegue automático: mirando hacia arriba o avanzando con el turbo.
        e.HeroPhase = "fly";
        this.airspeed = Math.max(speed, 12);
        const next = fly(e.WalkAltitude, e.WalkPitch, this.airspeed, dt);
        e.WalkAltitude = next.altitude;
        speed = next.ground;
      }
    } else if (e.HeroPhase === "jump") {
      if (forward > 0.4 && turbo) {
        // Avanzando con turbo tras saltar: despega.
        e.HeroPhase = "fly";
        this.airspeed = Math.max(speed, 12);
      } else {
        this.jumpVy = fallStep(this.jumpVy, dt);
        e.WalkAltitude += this.jumpVy * dt;
        speed = walkSpeed(EYE_HEIGHT_M, false) * 1.15;
        if (e.WalkAltitude <= EYE_HEIGHT_M && this.jumpVy <= 0) {
          // Aterrizaje: vuelve al suelo y frena el salto.
          this.landscape?.land(-this.jumpVy);
          this.sound.thud(-this.jumpVy);
          e.WalkAltitude = EYE_HEIGHT_M;
          e.HeroPhase = "walk";
          this.jumpVy = 0;
          this.takeoffLocked = true;
        }
      }
    }
    if (e.HeroPhase === "fly") {
      // Inercia: la velocidad responde al empuje, al aire y a la gravedad; la
      // trayectoria sigue la mirada y, sin avance, frena hasta flotar.
      const sound = soundSpeed(e.WalkAltitude);
      const past = this.airspeed;
      this.airspeed = flightStep(past, { throttle: forward, turbo, pitch: e.WalkPitch, altitude: e.WalkAltitude }, dt);
      if (past < sound && this.airspeed >= sound) {
        this.landscape?.boom();
        this.sound.boom();
      }
      ahead = 0;
      if (Math.abs(this.airspeed) > 0.05) {
        const next = fly(e.WalkAltitude, e.WalkPitch, this.airspeed, dt);
        const sink = (e.WalkAltitude - next.altitude) / dt;
        e.WalkAltitude = next.altitude;
        speed = Math.abs(next.ground);
        ahead = Math.sign(next.ground);
        if (next.altitude <= EYE_HEIGHT_M + 1e-4 && sink > 0) {
          this.landscape?.land(sink);
          this.sound.thud(sink);
          e.HeroPhase = "walk";
          this.takeoffLocked = true;
          this.airspeed = 0;
        }
      }
    } else {
      this.airspeed = 0;
    }
    this.flightHud.show(e.HeroPhase === "fly" ? Math.abs(this.airspeed) : 0, e.WalkAltitude);

    // Movimiento horizontal relativo a la cámara (2D en el suelo; en el aire,
    // la componente horizontal del vuelo). La cámara no gira al moverse.
    const moved = ahead !== 0 || strafe !== 0;
    if (moved) {
      const current = { lat: e.ObserverLat, lng: e.ObserverLong, heading: e.WalkHeading, pitch: e.WalkPitch };
      const next = step(current, ahead, strafe, 0, 0, dt, speed);
      e.ObserverLat = next.lat;
      e.ObserverLong = next.lng;
    }
    const changed =
      moved ||
      e.HeroPhase !== before.phase ||
      Math.abs(e.WalkAltitude - before.altitude) > 1e-9 ||
      Math.abs(e.WalkHeading - before.heading) > 1e-9;
    if (changed) e.update();
  }

  dispose(): void {
    cancelAnimationFrame(this.animationId);
    this.unsubscribe();
    this.observer.disconnect();
    this.diagramLayers.dispose();
    this.chartLayers.dispose();
    this.labelList.domElement.remove();
    this.horizon.remove();
    this.binocularMask.remove();
    this.beams.remove();
    this.reticle.remove();
    this.flightHud.remove();
    this.sound.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}


/** Dos círculos sobre fondo negro, encima de la vista y sin capturar punteros. */
function createBinocularMask(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "binoculars");
  svg.setAttribute("viewBox", "0 0 130 100");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("hidden", "");
  svg.innerHTML =
    '<defs><mask id="binocular-cutout"><rect x="-500" y="-500" width="1130" height="1100" fill="white"/>' +
    '<circle cx="47" cy="50" r="49" fill="black"/><circle cx="83" cy="50" r="49" fill="black"/></mask></defs>' +
    '<rect x="-500" y="-500" width="1130" height="1100" fill="black" fill-opacity="0.9" mask="url(#binocular-cutout)"/>';
  return svg;
}
