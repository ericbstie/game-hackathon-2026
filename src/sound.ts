// Every sound is made on the spot, so there are no audio files.
import type * as THREE from "three";
import { clamp, vec } from "./math";

let context: AudioContext | undefined;
let output: DynamicsCompressorNode;
let noise: AudioBuffer;

/** Browsers only allow sound after a click or a key press: call this from one. */
export function unlockSound() {
  if (!context) {
    context = new AudioContext();
    output = context.createDynamicsCompressor();
    output.connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  if (context.state === "suspended") void context.resume();
}

function envelope(at: number, attack: number, peak: number, length: number) {
  const gain = context!.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(output);
  return gain;
}
/** A note that slides from one pitch to another. */
function tone(
  delay: number,
  from: number,
  to: number,
  length: number,
  peak: number,
  type: OscillatorType = "sine",
  attack = 0.005,
) {
  const at = context!.currentTime + delay;
  const oscillator = context!.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, at);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  oscillator.connect(envelope(at, attack, peak, length));
  oscillator.start(at);
  oscillator.stop(at + length + 0.05);
}
/** Noise through a filter that slides from one pitch to another. */
function hiss(
  delay: number,
  from: number,
  to: number,
  length: number,
  peak: number,
  type: BiquadFilterType = "bandpass",
  q = 1.2,
  attack = 0.004,
) {
  const at = context!.currentTime + delay;
  const source = context!.createBufferSource();
  source.buffer = noise;
  const filter = context!.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  source.connect(filter);
  filter.connect(envelope(at, attack, peak, length));
  source.start(at);
  source.stop(at + length + 0.05);
}
const chord = (
  notes: number[],
  start: number,
  gap: number,
  length: number,
  peak: number,
  type: OscillatorType,
  attack: number,
) => notes.forEach((note, i) => tone(start + i * gap, note, note, length, peak, type, attack));

/** `k` is how loud it is; for `clunk` how far along the pipe, and for `land` how hard. */
const SOUNDS = {
  // the tool
  equip() {
    hiss(0, 900, 2600, 0.14, 0.12);
    tone(0.07, 190, 150, 0.08, 0.16, "square");
  },
  open() {
    hiss(0, 500, 3200, 0.18, 0.1);
    tone(0, 330, 660, 0.16, 0.08, "triangle");
  },
  close: () => hiss(0, 2400, 500, 0.14, 0.07),
  tick: () => tone(0, 1250, 900, 0.05, 0.09, "triangle"),
  select() {
    tone(0, 520, 520, 0.08, 0.12, "triangle");
    tone(0.06, 780, 780, 0.12, 0.12, "triangle");
  },
  valid: () => tone(0, 660, 990, 0.12, 0.07),
  deny() {
    tone(0, 150, 120, 0.12, 0.16, "square");
    tone(0.13, 130, 100, 0.14, 0.16, "square");
  },
  place() {
    tone(0, 140, 42, 0.38, 0.9); // weight landing
    hiss(0, 1800, 180, 0.28, 0.5, "lowpass", 0.7); // dirt
    tone(0.015, 410, 230, 0.11, 0.28, "square"); // two metal clunks
    tone(0.085, 560, 320, 0.1, 0.22, "square");
    chord([523, 659, 784, 1047], 0.16, 0.055, 0.55, 0.11, "triangle", 0.01);
    hiss(0.22, 5200, 2600, 0.75, 0.07, "highpass", 0.7, 0.1); // steam
  },
  charge: () => tone(0, 180, 720, 0.7, 0.08, "sawtooth", 0.3),
  remove() {
    tone(0, 620, 70, 0.4, 0.3, "triangle");
    hiss(0, 3000, 300, 0.45, 0.3, "lowpass", 0.7);
  },
  // pipes
  clunk(k: number) {
    const pitch = 210 * 2 ** (k * 1.5);
    tone(0, pitch * 1.5, pitch, 0.09, 0.22, "square");
    tone(0, pitch * 0.5, pitch * 0.3, 0.1, 0.3);
    hiss(0, 2600, 900, 0.05, 0.1);
  },
  set() {
    tone(0, 170, 70, 0.22, 0.5);
    hiss(0, 1400, 260, 0.16, 0.25, "lowpass", 0.7);
  },
  join() {
    tone(0, 330, 300, 0.1, 0.3, "square");
    tone(0.05, 740, 700, 0.22, 0.2, "triangle");
    hiss(0, 3800, 1500, 0.06, 0.16);
  },
  linked: () => chord([392, 523, 659, 784], 0.08, 0.07, 0.6, 0.12, "triangle", 0.01),
  pump(k: number) {
    tone(0, 150, 88, 0.16, 0.3 * k);
    hiss(0, 700, 260, 0.14, 0.12 * k, "lowpass", 0.8);
  },
  gulp(k: number) {
    tone(0, 120, 250, 0.13, 0.36 * k);
    tone(0.1, 300, 130, 0.2, 0.26 * k);
    tone(0.2, 880, 1320, 0.3, 0.04 * k, "triangle", 0.03);
  },
  spill(k: number) {
    tone(0, 420, 160, 0.16, 0.22 * k);
    hiss(0.02, 1600, 500, 0.22, 0.14 * k);
  },
  // tanks
  splash(k: number) {
    hiss(0, 1500, 320, 0.2, 0.2 * k, "bandpass", 0.9);
    for (let i = 0; i < 3; i++)
      tone([0, 0.06, 0.13][i]!, 260 + 170 * i + Math.random() * 120, 620 + 240 * i, 0.09, 0.13 * k);
  },
  hatch() {
    tone(0, 240, 170, 0.1, 0.22, "square");
    hiss(0.03, 700, 2600, 0.22, 0.12);
    tone(0.1, 520, 660, 0.16, 0.1, "triangle");
  },
  shut() {
    hiss(0, 2200, 600, 0.14, 0.09);
    tone(0.1, 170, 80, 0.14, 0.34);
    tone(0.1, 420, 330, 0.06, 0.12, "square");
  },
  // lightning
  zap(k: number) {
    const pitch = 900 + Math.random() * 900;
    for (let i = 0; i < 4; i++)
      hiss(i * 0.022 + Math.random() * 0.02, 2600 + Math.random() * 4200, 1800, 0.03, 0.2 * k, "bandpass", 3, 0.001);
    tone(0, pitch, pitch * 2.4, 0.07, 0.05 * k, "sawtooth", 0.002);
  },
  press(k: number) {
    tone(0, 96, 36, 0.3, 0.75 * k);
    tone(0, 260, 170, 0.09, 0.22 * k, "square");
    hiss(0, 900, 240, 0.14, 0.3 * k, "lowpass", 0.8);
    hiss(0.05, 6200, 3600, 0.3, 0.07 * k, "highpass", 0.8, 0.02); // it lets off steam
  },
  discharge(k: number) {
    tone(0, 1500, 180, 0.22, 0.2 * k, "sawtooth", 0.002);
    tone(0, 140, 48, 0.26, 0.6 * k);
    hiss(0, 7000, 1500, 0.2, 0.34 * k, "bandpass", 0.9, 0.001);
    hiss(0.16, 900, 3800, 0.4, 0.08 * k, "highpass", 0.7, 0.1); // the press goes up again
  },
  // the end
  throw(k: number) {
    tone(0, 120, 34, 0.5, 0.9 * k);
    tone(0, 230, 150, 0.16, 0.4 * k, "square");
    tone(0.06, 480, 300, 0.12, 0.2 * k, "square");
    hiss(0, 4200, 900, 0.12, 0.35 * k);
    hiss(0.03, 6500, 3000, 0.4, 0.12 * k, "highpass", 0.8, 0.01); // it sparks
  },
  shutter(k: number) {
    const pitch = 90 * 2 ** (k * 1.6);
    tone(0, pitch * 2, pitch, 0.12, 0.2);
    hiss(0, 900 + 1600 * k, 260, 0.1, 0.13);
  },
  blackout(k: number) {
    tone(0, 98, 24, 2.6, 0.95 * k);
    tone(0, 196, 48, 0.9, 0.35 * k, "triangle");
    hiss(0, 1200, 60, 1.7, 0.6 * k, "lowpass", 0.7);
  },
  // moving about
  step: () => hiss(0, 420 + Math.random() * 260, 160, 0.09, 0.11, "lowpass", 0.8),
  jump: () => hiss(0, 300, 1300, 0.16, 0.1),
  land(k: number) {
    tone(0, 95, 38, 0.26, 0.25 + 0.45 * k);
    hiss(0, 900, 140, 0.22, 0.16 + 0.3 * k, "lowpass", 0.7);
  },
  descend(k: number) {
    hiss(0, 380, 1500, 3.6, 0.5 * k, "bandpass", 0.7, 1.6);
    hiss(0, 700, 150, 4.2, 0.6 * k, "lowpass", 0.7, 1.2);
    tone(0, 132, 58, 4.2, 0.22 * k, "triangle", 1);
  },
  pane(k: number) {
    const note = [523, 587, 659, 784, 880][Math.floor(Math.random() * 5)]! * 2;
    tone(0, note, note, 0.5, 0.05 * k, "sine", 0.004);
    tone(0, note * 2.76, note * 2.76, 0.18, 0.016 * k, "sine", 0.002);
  },
  ignite() {
    hiss(0, 260, 1500, 0.5, 0.22, "bandpass", 0.8, 0.03);
    tone(0, 60, 120, 0.4, 0.22, "sine", 0.04);
  },
};
export type Sound = keyof typeof SOUNDS;
export function play(name: Sound, k = 0.5) {
  if (context?.state === "running") SOUNDS[name](k);
}
const ear = vec();
export const listenFrom = (position: THREE.Vector3) => ear.copy(position);
/** For sounds that come from a place in the world: they fade away with distance. */
export function playAt(name: Sound, at: THREE.Vector3, volume = 1) {
  const k = clamp(1 - at.distanceTo(ear) / 45, 0, 1) ** 2 * volume;
  if (k > 0.03) play(name, k);
}
export function mute(on: boolean) {
  if (!context) return;
  if (on) output.disconnect();
  else output.connect(context.destination);
}
let air: ReturnType<typeof startAir> | undefined;
function startAir(context: AudioContext) {
  const loop = (type: BiquadFilterType, frequency: number, q: number) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(output);
    source.start();
    return { filter, gain };
  };
  const hum = context.createGain();
  hum.gain.value = 0;
  hum.connect(output);
  for (const [frequency, volume] of [
    [55, 0.5],
    [82.6, 0.3],
    [110.4, 0.16],
    [165.2, 0.07],
  ] as const) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.value = volume;
    oscillator.connect(gain);
    gain.connect(hum);
    oscillator.start();
  }
  return { jet: loop("lowpass", 420, 0.7), wind: loop("bandpass", 500, 0.6), hum };
}
/** The jets, the wind and open space, each from 0 to 1. Call every frame. */
export function setAir({ jet = 0, wind = 0, space = 0, speed = 0 }) {
  if (context?.state !== "running") return;
  air ??= startAir(context);
  const now = context.currentTime;
  air.jet.gain.gain.setTargetAtTime(jet * 0.26, now, 0.09);
  air.jet.filter.frequency.setTargetAtTime(240 + jet * 420 + speed * 420, now, 0.09);
  air.wind.gain.gain.setTargetAtTime(wind * 0.22, now, 0.15);
  air.wind.filter.frequency.setTargetAtTime(320 + speed * 1500, now, 0.15);
  air.hum.gain.setTargetAtTime(space * 0.05, now, 0.8);
}
