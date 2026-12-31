import type * as THREE from "three";
import { lerp } from "../math";
import { type Effect, EFFECTS, hear, isOn, output, start } from "./output";

export { listenFrom, loadSounds, mute, unlockSound } from "./output";
export { hum } from "./ambience";

/** You hear what is under your feet. */
let ground: Effect = "step on stone";
export const walkOn = (step: Effect) => (ground = step);

export type Sound = Effect | "step";
/** How `play` uses its number: how far along a pipe, how many are still open, how long ago the last one fell, or how hard you land. */
const BY_K: Partial<Record<Sound, (k: number) => { loud?: number; rate?: number }>> = {
  clunk: (k) => ({ rate: lerp(0.85, 1.3, k) }),
  slam: (k) => ({ loud: lerp(0.5, 1, k), rate: lerp(1.15, 0.85, k) }),
  // louder than the file can hold, because the song has made everything quieter by then
  blackout: () => ({ loud: 1.9 }),
  shutter: (k) => ({ rate: lerp(0.75, 1.35, k) }),
  land: (k) => ({ loud: 0.25 + 0.75 * k, rate: lerp(1.2, 0.9, k) }),
};

const last = new Map<Effect, number>();
/** One of its takes, never the same twice in a row, and never at quite the same speed. */
function take(name: Effect, how: { loud?: number; rate?: number; side?: number; dull?: number }) {
  const takes = EFFECTS[name];
  let i = Math.floor(Math.random() * takes.length);
  if (i === last.get(name)) i = (i + 1) % takes.length;
  last.set(name, i);
  start(takes[i]!, {
    ...how,
    rate: (how.rate ?? 1) * lerp(0.95, 1.05, Math.random()),
  });
}
export function play(name: Sound, k = 0.5) {
  if (isOn()) take(name === "step" ? ground : name, BY_K[name]?.(k) ?? {});
}

/** how many of a sound there were just now: every one more is quieter, or a factory would be a machine gun */
const crowds = new Map<Effect, { count: number; at: number }>();
/** seconds in which most of a crowd is forgotten */
const FORGET = 0.6;
const CROWD = 7;
/** For sounds that come from a place in the world: they fade away with distance, and get duller. */
export function playAt(name: Effect, at: THREE.Vector3, volume = 1) {
  if (!isOn()) return;
  const { near, side } = hear(at);
  if (near * volume < 0.02) return;
  const now = output!.context.currentTime;
  const crowd = crowds.get(name);
  const count = crowd ? crowd.count * Math.exp((crowd.at - now) / FORGET) : 0;
  if (count > CROWD) return;
  // one that is far away hardly counts
  crowds.set(name, { count: count + near, at: now });
  take(name, {
    loud: (near * volume) / (1 + 0.35 * count),
    side,
    dull: 900 + 19000 * near,
  });
}
