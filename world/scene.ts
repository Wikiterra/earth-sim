/**
 * scene.ts — composición de la escena, cámara orbital y bucle de dibujo.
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
  Raycaster,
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
import { offsetPoint } from "../core/local-terrain";
import { Landscape } from "./landscape";
import { ChartLayers } from "./chart-layers";
import { DiagramLayers } from "./diagram-layers";
import {
  MAX_ALTITUDE_M,
  MIN_ALTITUDE_M,
  RUN_MPS,
  WALK_FOV,
  WALK_FOV_MIN,
  WALK_MPS,
  step,
  climbSpeed,
} from "../core/walker";
import { FOCAL_FRAME_MM, FOCAL_MIN_MM, FOCAL_FIRST_PERSON_MM } from "../core/horizon-view";
import { toRadians, UNITS_PER_KM, orbitalView, effectiveZoom } from "./space";
import { buildGeometry, createMaterial, createRim } from "./surface";

/** Grados girados al arrastrar el ancho completo de la ventana (web: MouseViewRotationIncrement). */
/** A pie: hasta dónde se anda con un clic, hasta dónde se salta y cuánto dura el paseo. */
const MAX_STROLL_M = 60;
const MAX_JUMP_M = 20_000;
const STROLL_S = 0.7;
const ROTATE_DEG = 200;
const WHEEL_ZOOM = 1.15;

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
  private readonly thicknessOfGroundKm = 350;
  private readonly sunDirection: Points = createLuminary("sun");
  private readonly moonValue: Points = createLuminary("moon");
  private readonly diagramLayers = new DiagramLayers();
  private readonly chartLayers = new ChartLayers();
  private readonly labelList = new CSS2DRenderer();
  private readonly horizon = document.createElement("canvas");
  private readonly binocularMask = createBinocularMask();
  private map: Texture | null = null;
  private surfaceUniforms: SurfaceUniforms | null = null;

  private animationId = 0;
  private firstFrame = false;
  private landscape: Landscape | null = null;
  private clock = 0;
  /** Zoom dibujado: persigue a `state.Zoom` para que la rueda no dé saltos. */
  private smoothZoom = 1.4;
  private readonly pressedKeys = new Set<string>();
  /** Empuje de la palanca táctil: adelante y lateral, de −1 a 1. */
  private thrust = { forward: 0, strafe: 0 };
  private readonly unsubscribe: () => void;
  private readonly observer: ResizeObserver;

  private kmPerPixel = 1;
  /** Paseo en curso tras un clic en el suelo. */
  private stroll: { from: { lat: number; lng: number }; bearing: number; distance: number; progress: number } | null = null;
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

    // Horizonte geométrico y refractado de la vista a pie, encima del WebGL.
    this.horizon.className = "horizon";
    this.horizon.style.position = "absolute";
    this.horizon.style.inset = "0";
    this.horizon.style.width = "100%";
    this.horizon.style.height = "100%";
    this.horizon.style.pointerEvents = "none";
    this.horizon.style.zIndex = "1";
    this.horizon.hidden = true;
    container.append(this.horizon, this.binocularMask);

    this.camera = new PerspectiveCamera(45, 1, 0.5, 2000);
    this.scene.background = new Color("#05070d");
    this.scene.add(this.surfaceGroup, this.skyGroup, this.diagramLayers.group, this.chartLayers.group);
    this.skyGroup.add(this.sunDirection, this.moonValue);

    void loadMap()
      .then((texture) => {
        this.map = texture;
        if (this.surfaceUniforms) this.surfaceUniforms.map.value = texture;
        this.refresh();
        // La elevación pesa más: llega después y repinta el mismo mapa.
        return loadRelief().then(() => this.refresh());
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
    if (!this.map || !currentTerrain() || style === this.paintedStyle) return;
    this.paintedStyle = style;
    void paintStyle(style).then(() => {
      if (this.map) this.map.needsUpdate = true;
      // El minimapa lee el mismo lienzo.
      this.state.update();
    });
  }

  private relief() {
    const terrain = currentTerrain();
    const scale = this.state.MapRelief;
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
    this.rim = createRim(forma, RADIUS_FE, this.thicknessOfGroundKm);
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
    if (e.WalkMode) {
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
    this.binocularMask.toggleAttribute("hidden", !(e.HorizonMode && e.FocalMm >= FOCAL_FRAME_MM));
    // Las etiquetas de la carta son de la vista orbital.
    this.labelList.domElement.hidden = e.WalkMode;
    if (e.WalkMode) {
      if (!this.landscape) {
        this.landscape = new Landscape(e, this.renderer);
        this.landscape.resize(this.renderer.domElement.clientWidth || 1, this.renderer.domElement.clientHeight || 1);
      }
      this.landscape.refresh();
    } else if (this.landscape) {
      this.landscape.dispose();
      this.landscape = null;
    }

    this.placeCamera();
  }

  private placeCamera(): void {
    const e = this.state;
    const width = this.renderer.domElement.clientWidth || 1;
    const high = this.renderer.domElement.clientHeight || 1;
    const distance = e.CameraDistance;
    const view = orbitalView(distance, effectiveZoom(this.smoothZoom, width / high));
    this.camera.fov = view.fov;

    // Modelo z-arriba a three Y-arriba: (x, y, z) → (x, z, −y).
    const pose = orbitPose({
      shape: e.WorldShape,
      radius: RADIUS_FE,
      direction: e.CameraDirection,
      height: e.CameraHeight,
      distance: distance * view.scale,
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

  /** Clic en el suelo: andar hasta allí si está cerca, o saltar si está lejos. */
  private goTo(clientX: number, clientY: number): void {
    if (!this.landscape) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const hit = this.landscape.pick(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2);
    if (!hit || hit.distance > MAX_JUMP_M) return;
    const from = { lat: this.state.ObserverLat, lng: this.state.ObserverLong };
    this.stroll = { from, bearing: hit.bearing, distance: hit.distance, progress: hit.distance > MAX_STROLL_M ? 1 : 0 };
    // Un salto largo se funde, como al pasar de una foto a otra.
    if (hit.distance > MAX_STROLL_M) this.renderer.domElement.animate([{ opacity: 0.2 }, { opacity: 1 }], 350);
  }

  private advanceStroll(dt: number): void {
    const s = this.stroll;
    if (!s) return;
    s.progress = Math.min(1, s.progress + dt / STROLL_S);
    const eased = s.progress * s.progress * (3 - 2 * s.progress);
    const p = offsetPoint(s.from.lat, s.from.lng, s.bearing, s.distance * eased);
    this.state.ObserverLat = p.lat;
    this.state.ObserverLong = p.lng;
    if (s.progress >= 1) this.stroll = null;
    this.state.update();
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

  push(forward: number, strafe: number): void {
    this.thrust = { forward, strafe };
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
    canvasHost.addEventListener("dblclick", (ev) => {
      if (!this.state.WalkMode) this.flyTo(ev.clientX, ev.clientY);
    });
    const twist = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? { angle: Math.atan2(b.y - a.y, b.x - a.x), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } : null;
    };
    canvasHost.addEventListener("pointerdown", (ev) => {
      this.flight = null;
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      canvasHost.setPointerCapture(ev.pointerId);
    });
    const release = (ev: PointerEvent) => {
      pointers.delete(ev.pointerId);
      if (canvasHost.hasPointerCapture(ev.pointerId)) canvasHost.releasePointerCapture(ev.pointerId);
    };
    let pressedAt = { x: 0, y: 0 };
    canvasHost.addEventListener("pointerdown", (ev) => {
      pressedAt = { x: ev.clientX, y: ev.clientY };
      this.stroll = null;
    });
    canvasHost.addEventListener("pointerup", (ev) => {
      // Un toque sin arrastrar, a pie, es «ve allí».
      if (this.state.WalkMode && pointers.size === 1 && Math.hypot(ev.clientX - pressedAt.x, ev.clientY - pressedAt.y) < 5) {
        this.goTo(ev.clientX, ev.clientY);
      }
    });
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
        this.state.WalkHeading -= (dx / high) * verticalSpan;
        this.state.WalkPitch -= (dy / high) * verticalSpan;
      } else if (this.state.WalkMode) {
        // Mirar: el rumbo gira con el arrastre horizontal y el cabeceo con el vertical.
        this.state.WalkHeading -= (dx / width) * ROTATE_DEG;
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
      // Un control enfocado (la barra de altura) ya se ha quedado con la tecla.
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement || ev.defaultPrevented) return;
      this.pressedKeys.add(ev.code);
      if (!this.state.WalkMode && !ev.ctrlKey && !ev.metaKey) {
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
      if (ev.code === "KeyE" || ev.code === "KeyQ") ev.preventDefault();
    };
    const onKeyUp = (ev: KeyboardEvent) => this.pressedKeys.delete(ev.code);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", () => this.pressedKeys.clear());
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
    if (this.landscape) this.moveWalker(dt);
    if (this.landscape) this.advanceStroll(dt);
    else this.stroll = null;
    this.steerCamera(dt);
    if (this.landscape) {
      this.landscape.renderScene(this.renderer);
      const width = this.renderer.domElement.clientWidth || 1;
      const high = this.renderer.domElement.clientHeight || 1;
      this.landscape.drawLines(this.horizon, width, high, Math.min(window.devicePixelRatio, 2));
    } else {
      this.renderer.render(this.scene, this.camera);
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

  /** Teclado del caminante: WASD/flechas andan, Q/E suben y bajan, Mayús corre. */
  private moveWalker(dt: number): void {
    if (dt <= 0) return;
    const t = this.pressedKeys;
    const forward = (t.has("KeyW") || t.has("ArrowUp") ? 1 : 0) - (t.has("KeyS") || t.has("ArrowDown") ? 1 : 0) + this.thrust.forward;
    const strafe = (t.has("KeyD") || t.has("ArrowRight") ? 1 : 0) - (t.has("KeyA") || t.has("ArrowLeft") ? 1 : 0) + this.thrust.strafe;
    const climb = (t.has("KeyE") ? 1 : 0) - (t.has("KeyQ") ? 1 : 0);
    const fast = t.has("ShiftLeft") || t.has("ShiftRight");

    if (climb !== 0) {
      const height = this.state.WalkAltitude;
      this.state.WalkAltitude = Math.min(Math.max(height + climb * climbSpeed(height) * dt, MIN_ALTITUDE_M), MAX_ALTITUDE_M);
    }
    if (forward === 0 && strafe === 0) {
      if (climb !== 0) this.state.update();
      return;
    }

    const current = {
      lat: this.state.ObserverLat,
      lng: this.state.ObserverLong,
      heading: this.state.WalkHeading,
      pitch: this.state.WalkPitch,
    };
    const next = step(current, forward, strafe, 0, 0, dt, fast ? RUN_MPS : WALK_MPS);
    this.state.ObserverLat = next.lat;
    this.state.ObserverLong = next.lng;
    this.state.update();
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
