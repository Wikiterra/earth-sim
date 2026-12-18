/**
 * detail-patch.ts — al acercarse, un parche de alta resolución sobre la zona
 * mirada, en la misma geometría que el mapa. El mapa de abajo se recorta ahí.
 */

import {
  BufferGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Float32BufferAttribute,
  Group,
  Mesh,
  type ShaderMaterial,
  SRGBColorSpace,
  type Vector4,
} from "three";
import { paintPatch, type MapStyle } from "../core/map-paint";
import { TILE_PX, tileBlock, tileLat, tileLng, zoomFor, type Block } from "../core/tiles";
import { latLngToScene, raisePoint, type Shape } from "../core/world-geometry";
import { fetchBlock } from "./elevation-tiles";
import { mapImage } from "./sky";
import { aThree } from "./space";
import { createMaterial } from "./surface";

const SIDE = 5;
const GRID = 240;
const SETTLE_MS = 250;
/** Alto, en píxeles, de las franjas con que se reproyecta el color regional. */
const BAND = 8;

export interface PatchRequest {
  lat: number;
  lng: number;
  /** Km por píxel en el centro de la vista. */
  km: number;
  shape: Shape;
  style: MapStyle;
  /** Exageración del relieve elegida para el mapa. */
  relief: number;
}

export class DetailPatch {
  readonly group = new Group();
  private mesh: Mesh | null = null;
  private wanted = "";
  private timer = 0;

  constructor(
    private readonly radius: number,
    /** El material del mapa: se comparte su luz y se le abre el hueco. */
    private readonly base: () => ShaderMaterial | null,
    private readonly onChange: () => void,
  ) {}

  get active(): boolean {
    return this.mesh !== null;
  }

  request(r: PatchRequest): void {
    const block = tileBlock(r.lat, r.lng, zoomFor(r.km, r.lat), SIDE);
    const key = `${block.z}/${block.x}/${block.y}|${r.shape}|${r.style}|${r.relief}`;
    if (key === this.wanted) return;
    this.wanted = key;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.build(key, r, block), SETTLE_MS);
  }

  clear(): void {
    window.clearTimeout(this.timer);
    this.wanted = "";
    if (!this.mesh) return;
    this.drop();
    (this.base()?.uniforms.hole?.value as Vector4 | undefined)?.set(2, 2, -1, -1);
    this.onChange();
  }

  private drop(): void {
    if (!this.mesh) return;
    this.group.remove(this.mesh);
    this.mesh.geometry.dispose();
    const material = this.mesh.material as ShaderMaterial;
    (material.uniforms.map!.value as CanvasTexture).dispose();
    material.dispose();
    this.mesh = null;
  }

  private async build(key: string, r: PatchRequest, block: Block): Promise<void> {
    let elevation: Float32Array;
    try {
      elevation = await fetchBlock(block);
    } catch {
      this.wanted = "";
      return;
    }
    const base = this.base();
    if (key !== this.wanted || !base) return;

    const size = block.side * TILE_PX;
    const west = tileLng(block.x, block.z);
    const east = tileLng(block.x + block.side, block.z);
    const latAt = (v: number) => tileLat(block.y + v * block.side, block.z);
    const north = latAt(0);
    const south = latAt(1);
    const metresPerPixel = Float32Array.from(
      { length: size },
      (_, row) => ((east - west) / size) * 111_320 * Math.cos((latAt(row / size) * Math.PI) / 180),
    );

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    // Color regional: el mapa del mundo, reproyectado franja a franja.
    const world = mapImage();
    if (world) {
      const x = ((west + 180) / 360) * world.width;
      const w = ((east - west) / 360) * world.width;
      for (let row = 0; row < size; row += BAND) {
        const top = latAt(row / size);
        const y = ((90 - top) / 180) * world.height;
        const h = ((top - latAt((row + BAND) / size)) / 180) * world.height;
        ctx.drawImage(world, x, y, w, Math.max(h, 0.01), 0, row, size, BAND);
      }
    }
    const pixels = paintPatch({
      metresPerPixel,
      elevation,
      tint: ctx.getImageData(0, 0, size, size).data,
      width: size,
      height: size,
      style: r.style,
    });
    ctx.putImageData(new ImageData(pixels, size, size), 0, 0);

    // De cerca la exageración se modera: una isla no necesita la de un continente.
    const spanKm = (metresPerPixel[size >> 1]! * size) / 1000;
    const scale = r.relief > 0 ? Math.min(r.relief, Math.max((r.relief * spanKm) / 6000, 1.5)) : 0;
    const positions: number[] = [];
    const uvs: number[] = [];
    const geoUvs: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= GRID; j += 1) {
      const lat = latAt(j / GRID);
      for (let i = 0; i <= GRID; i += 1) {
        const lng = west + ((east - west) * i) / GRID;
        const sx = Math.min(Math.round((i / GRID) * size), size - 1);
        const sy = Math.min(Math.round((j / GRID) * size), size - 1);
        const km = (Math.max(elevation[sy * size + sx]!, 0) / 1000) * scale;
        const v = aThree(raisePoint(r.shape, this.radius, latLngToScene(r.shape, this.radius, lat, lng), km));
        positions.push(v.x, v.y, v.z);
        uvs.push(i / GRID, j / GRID);
        geoUvs.push((lng + 180) / 360, (90 - lat) / 180);
        if (i < GRID && j < GRID) {
          const a = j * (GRID + 1) + i;
          const c = a + GRID + 1;
          indices.push(a, c, a + 1, a + 1, c, c + 1);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.setAttribute("geoUv", new Float32BufferAttribute(geoUvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = false;
    texture.anisotropy = 8;
    const material = createMaterial(texture);
    // El parche no se repite a los lados, como sí hace el mapa del mundo.
    texture.wrapS = ClampToEdgeWrapping;
    for (const [name, uniform] of Object.entries(base.uniforms)) {
      if (name !== "map" && name !== "hole") material.uniforms[name] = uniform;
    }

    this.drop();
    this.mesh = new Mesh(geometry, material);
    this.group.add(this.mesh);
    (base.uniforms.hole!.value as Vector4).set((west + 180) / 360, (90 - north) / 180, (east + 180) / 360, (90 - south) / 180);
    this.onChange();
  }
}
