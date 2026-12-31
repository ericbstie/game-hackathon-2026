// Building blocks for sounds, as plain samples. Things ring here the way they do in the real world: many partials that don't
// belong to one note, and that die out as fast as the material lets them.
import { clamp, TAU } from "../../src/math";

export const RATE = 44100;
export type Signal = Float32Array<ArrayBuffer>;
type Curve = number | ((t: number) => number);

let seed = 1;
/** The same numbers every time, so that what was measured is what you hear. */
export function reseed(to: number) {
  seed = to;
}
export function random(from = 0, to = 1) {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return from + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (to - from);
}
/** Evenly spread over octaves, as pitches are. */
export const randomPitch = (from: number, to: number) => from * (to / from) ** random();

const at = (curve: Curve, t: number) => (typeof curve === "number" ? curve : curve(t));
const empty = (seconds: number): Signal => new Float32Array(Math.ceil(seconds * RATE));

export const noise = (seconds: number) => empty(seconds).map(() => random(-1, 1));
/** Deep noise, as of something huge and far away. */
export function rumble(seconds: number) {
  let level = 0;
  return noise(seconds).map((x) => (level = level * 0.985 + x * 0.17));
}
export const shape = (signal: Signal, curve: (t: number) => number) => signal.map((x, i) => x * curve(i / RATE));
/** Up in `attack` seconds, and then down to a third every `fall` seconds. */
export const hit =
  (attack: number, fall: number, from = 0) =>
  (t: number) =>
    t < from ? 0 : Math.min(1, (t - from) / attack) * Math.exp(-Math.max(0, t - from - attack) / fall);
/** From 0 to 1 and back, in `seconds`. */
export const swell =
  (seconds: number, power = 1) =>
  (t: number) =>
    Math.sin(Math.PI * clamp(t / seconds, 0, 1)) ** power;
/** Wanders between two values, about `pace` times a second, and comes back to where it began after `seconds`. */
export function wander(from: number, to: number, pace: number, seconds: number) {
  const points = Array.from({ length: Math.max(2, Math.round(pace * seconds)) }, () => random(from, to));
  return (t: number) => {
    const place = ((t / seconds) % 1) * points.length;
    const i = Math.floor(place);
    const k = (1 - Math.cos((place - i) * Math.PI)) / 2;
    return points[i % points.length]! * (1 - k) + points[(i + 1) % points.length]! * k;
  };
}

/** Lets through what is below, above or around a pitch, which can move. A higher `q` is a narrower band. */
export function filter(signal: Signal, kind: "low" | "high" | "band", pitch: Curve, q = 0.7) {
  const out = new Float32Array(signal.length);
  const k = 1 / q;
  let [a, b, g, scale] = [0, 0, 0, 0];
  for (let i = 0; i < signal.length; i++) {
    if (i % 16 === 0) {
      g = Math.tan((Math.PI * clamp(at(pitch, i / RATE), 10, RATE * 0.45)) / RATE);
      scale = 1 / (1 + g * (g + k));
    }
    const high = (signal[i]! - (k + g) * a - b) * scale;
    const band = g * high + a;
    const low = g * band + b;
    a = g * high + band;
    b = g * band + low;
    out[i] = kind === "low" ? low : kind === "high" ? high : band * k;
  }
  return out;
}

/** Adds signals up, each from a moment on and as loud as you say. */
export function mix(...parts: [signal: Signal, from?: number, volume?: number][]) {
  const out = empty(Math.max(...parts.map(([signal, from = 0]) => from + signal.length / RATE)));
  for (const [signal, from = 0, volume = 1] of parts) {
    const start = Math.round(from * RATE);
    for (let i = 0; i < signal.length; i++) out[start + i]! += signal[i]! * volume;
  }
  return out;
}

/**
 * How fast a material swallows its own ringing: per second, and more for high pitches. After table 1 in Sterling and others,
 * "Interactive modal sound synthesis using probabilistic damping models". The machines here are full of stuff, so their
 * steel is damped far more than that of a wrench.
 */
const MATERIALS = {
  glass: [62, 1.6e-7],
  steel: [44, 9e-8],
  machine: [95, 1.3e-7],
  wood: [130, 4e-7],
  stone: [170, 3e-7],
} as const;
/** Something that is struck: `low` is its deepest pitch, and `hard` the highest pitch that the blow wakes. */
export function strike(material: keyof typeof MATERIALS, low: number, hard: number, partials = 18, spread = 0.45) {
  const [always, high] = MATERIALS[material];
  // a blow is a short scrape rather than one click
  const blow = filter(shape(noise(0.012), hit(0.0006, 0.0022)), "low", hard);
  const out = empty(Math.min(1.6, 14 / always + 0.05));
  let pitch = low;
  for (let n = 0; n < partials && pitch < RATE * 0.42; n++) {
    const w = (TAU * pitch) / RATE;
    const fall = Math.exp(-(always + high * (TAU * pitch) ** 2) / 2 / RATE);
    // the first few are held by what it stands on, or you would hear a note
    const volume =
      ((n < 3 ? 0.5 : 1) * random(0.35, 1) * Math.sin(w)) / (1 + (pitch / hard) ** 2) / Math.sqrt(1 + n * 0.35);
    const [c, r] = [2 * fall * Math.cos(w), fall * fall];
    let [y1, y2] = [0, 0];
    for (let i = 0; i < out.length; i++) {
      const y = (blow[i] ?? 0) * volume + c * y1 - r * y2;
      out[i]! += y;
      [y2, y1] = [y1, y];
    }
    pitch += low * spread * random(0.25, 1.6) * (1 + n * 0.06);
  }
  return out;
}

/** Many tiny knocks, such as gravel, embers or sparks: `pace` is how many a second. */
export function crumbs(seconds: number, pace: Curve, from: number, to: number, q = 2.2) {
  const BANDS = 5;
  const out = empty(seconds);
  for (let band = 0; band < BANDS; band++) {
    const knocks = empty(seconds);
    for (let i = 0; i < knocks.length; i++)
      if (random() < at(pace, i / RATE) / BANDS / RATE) knocks[i] = random(-1, 1) * random() * 6;
    const low = from * (to / from) ** ((band + random(0.2, 0.8)) / BANDS);
    filter(knocks, "band", low, q).forEach((x, i) => (out[i]! += x));
  }
  return out;
}

/**
 * Air bubbles in a liquid: a bubble of `r` millimetres sings at 3000 / r Hz, briefly, and higher as it comes up. After van den
 * Doel, "Physically based models for liquid sounds".
 */
export function bubbles(seconds: number, count: number, small: number, large: number, when = (k: number) => k) {
  const out = empty(seconds + 0.25);
  for (let n = 0; n < count; n++) {
    const r = randomPitch(small, large);
    const start = Math.floor(when(random()) * seconds * RATE);
    const fall = 130 / r + 230 / r ** 1.5;
    const rise = random(0.02, 0.12) * fall;
    const volume = random(0.2, 1) * (r / large) ** 0.7;
    let phase = random(0, 1);
    for (let i = 0; start + i < out.length; i++) {
      const t = i / RATE;
      const level = Math.exp(-fall * t);
      if (level < 0.001) break;
      phase += (TAU * (3000 / r) * (1 + rise * t)) / RATE;
      out[start + i]! += Math.sin(phase) * level * volume * Math.min(1, t * 900);
    }
  }
  return out;
}

/** What comes back from a large place: `seconds` until it is gone, duller all the time. */
export function echo(signal: Signal, seconds: number, amount: number, dull = 2600) {
  const lines = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617].map((time) => {
    const length = Math.round(time * RATE);
    return {
      delay: new Float32Array(length),
      i: 0,
      back: 10 ** ((-3 * time) / seconds),
      last: 0,
    };
  });
  const smooth = 1 - Math.exp((-TAU * dull) / RATE);
  const out = empty(signal.length / RATE + seconds * 0.8);
  for (let i = 0; i < out.length; i++) {
    const dry = signal[i] ?? 0;
    let sum = 0;
    for (const line of lines) sum += line.last += (line.delay[line.i]! * line.back - line.last) * smooth;
    for (const line of lines) {
      line.delay[line.i] = dry + line.last - sum / 3;
      line.i = (line.i + 1) % line.delay.length;
    }
    out[i] = dry + sum * amount;
  }
  return out;
}

/** Runs on without a seam: what comes after `seconds` is laid over its beginning, for `over` seconds. */
export function loop(signal: Signal, seconds: number, over: number): Signal {
  const fade = Math.round(over * RATE);
  const length = Math.round(seconds * RATE);
  return signal.slice(0, length).map((x, i) => {
    if (i >= fade) return x;
    const k = (i / fade) * (Math.PI / 2);
    return x * Math.sin(k) + signal[length + i]! * Math.cos(k);
  });
}

/** How loud something is at its loudest, or as a whole, in decibels, about as an ear weighs it. */
export function loudness(signal: Signal, isWhole = false) {
  const deep = filter(signal, "high", 70);
  const bright = filter(signal, "high", 1700);
  const window = isWhole ? signal.length : Math.round(0.1 * RATE);
  let [sum, most] = [0, 0];
  for (let i = 0; i < signal.length; i++) {
    const heard = (n: number) => (n < 0 ? 0 : (deep[n]! + 0.6 * bright[n]!) ** 2);
    sum += heard(i) - heard(i - window);
    most = Math.max(most, sum);
  }
  return 10 * Math.log10(most / window + 1e-12);
}
/** Sets how loud something is, rounds off the peaks that would then be too high, and lets it end softly. */
export function level(signal: Signal, decibels: number) {
  const clean = filter(signal, "high", 28);
  const volume = 10 ** ((decibels - loudness(clean)) / 20);
  const end = clean.length * 0.25;
  return clean.map((x, i) => Math.tanh(x * volume) * Math.sin((Math.PI / 2) * Math.min(1, (clean.length - i) / end)));
}
/** The same for a loop, as a whole. */
export function levelLoop(signal: Signal, decibels: number): Signal {
  // the filter has to have heard the end already when it comes to the beginning
  const twice = new Float32Array(signal.length * 2);
  twice.set(signal);
  twice.set(signal, signal.length);
  const clean = filter(twice, "high", 28).slice(signal.length);
  const volume = 10 ** ((decibels - loudness(clean, true)) / 20);
  return clean.map((x) => Math.tanh(x * volume));
}
