/**
 * sound.ts — sonido del modo Explorar, generado con Web Audio (sin ficheros):
 * viento, agua, láser, pasos, golpes y estampido. El navegador solo deja sonar
 * tras un clic o una tecla (`unlock`).
 */

import { waterMix, windMix } from "../core/sound-mix";

const KEY = "earthsim.sound";
let muted = readMuted();
const listeners = new Set<() => void>();

function readMuted(): boolean {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
}

export const isMuted = (): boolean => muted;

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(KEY, value ? "off" : "on");
  } catch {
    // Sin almacenamiento, vale solo para esta visita.
  }
  for (const listener of listeners) listener();
}

export interface SoundFrame {
  speed: number;
  altitude: number;
  airRatio: number;
  water: boolean;
  laser: boolean;
}

export interface Sound {
  unlock(): void;
  update(frame: SoundFrame): void;
  step(water: boolean): void;
  /** Golpe contra el suelo a `impact` m/s. */
  thud(impact: number): void;
  boom(): void;
  silence(): void;
  dispose(): void;
}

interface Graph {
  context: AudioContext;
  master: GainNode;
  noise: AudioBuffer;
  wind: { gain: GainNode; filter: BiquadFilterNode };
  water: GainNode;
  laser: GainNode;
}

export function createSound(): Sound {
  let graph: Graph | null = null;

  const build = (): Graph => {
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(context.destination);
    // Dos segundos de ruido blanco: la materia prima de casi todo.
    const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;

    const loop = (type: BiquadFilterType, frequency: number) => {
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      const gain = context.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(master);
      source.start();
      return { gain, filter };
    };
    const wind = loop("lowpass", 300);
    const water = loop("bandpass", 600);
    // El rumor del agua va y viene como las olas.
    const swell = context.createOscillator();
    swell.frequency.value = 0.35;
    const depth = context.createGain();
    depth.gain.value = 250;
    swell.connect(depth).connect(water.filter.frequency);
    swell.start();

    const laser = context.createGain();
    laser.gain.value = 0;
    for (const frequency of [180, 183.5]) {
      const tone = context.createOscillator();
      tone.type = "sawtooth";
      tone.frequency.value = frequency;
      tone.connect(laser);
      tone.start();
    }
    laser.connect(master);
    return { context, master, noise, wind, water: water.gain, laser };
  };

  /** Ráfaga de ruido filtrado que decae. */
  const burst = (frequency: number, seconds: number, volume: number) => {
    if (!graph || muted) return;
    const { context, master, noise } = graph;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(frequency, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(frequency * 0.2, 40), now + seconds);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(now, Math.random());
    source.stop(now + seconds);
  };

  const ramp = (param: AudioParam, value: number) => {
    if (graph) param.setTargetAtTime(value, graph.context.currentTime, 0.08);
  };

  const listener = () => {
    if (graph) ramp(graph.master.gain, muted ? 0 : 0.6);
  };
  listeners.add(listener);

  return {
    unlock() {
      graph ??= build();
      if (graph.context.state === "suspended") void graph.context.resume();
    },
    update({ speed, altitude, airRatio, water, laser }) {
      if (!graph) return;
      const wind = windMix(speed, airRatio);
      ramp(graph.wind.gain.gain, wind.gain);
      ramp(graph.wind.filter.frequency, wind.cutoff);
      ramp(graph.water.gain, waterMix(water, altitude));
      ramp(graph.laser.gain, laser ? 0.08 : 0);
    },
    step(water) {
      burst(water ? 2600 : 700, water ? 0.18 : 0.09, water ? 0.25 : 0.18);
    },
    thud(impact) {
      burst(420, 0.25 + Math.min(impact / 100, 0.5), Math.min(0.2 + impact / 60, 1));
    },
    boom() {
      burst(900, 1.4, 1.2);
    },
    silence() {
      if (!graph) return;
      for (const param of [graph.wind.gain.gain, graph.water.gain, graph.laser.gain]) ramp(param, 0);
    },
    dispose() {
      listeners.delete(listener);
      void graph?.context.close();
      graph = null;
    },
  };
}
