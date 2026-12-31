// What you hear when nothing happens: the air of a world, the fog between them, the sun, and machines at work close by.
import type * as THREE from "three";
import type { Player } from "../player";
import { smoothstep, vec } from "../math";
import type { Planet } from "../world/planet";
import type { DysonSphere } from "../world/sphere";
import { SUN_AT } from "../world/sun";
import { playAt, walkOn } from "./index";
import { type Effect, hear, isOn, type Loop, makeLoop, stepAway } from "./output";

/** Something that happens now and then, about every so many seconds. */
interface Chance {
  sound: Effect;
  every: number;
  /** at one of these places, or else somewhere around you */
  at?: Planet["spots"][number]["kind"];
  volume?: number;
}
interface Air {
  bed: Loop;
  step: Effect;
  chances: Chance[];
  /** what goes on around its special places, and how far you hear that, in metres */
  spots?: { kind: Planet["spots"][number]["kind"]; loop: Loop; reach: number };
}
const AIRS: Record<string, Air> = {
  Prism: {
    bed: "breeze",
    step: "step on stone",
    chances: [{ sound: "creak", every: 9 }],
  },
  Cinder: {
    bed: "heat",
    step: "step on ash",
    chances: [
      { sound: "blub", every: 1.6, at: "volcano" },
      { sound: "rockfall", every: 26 },
    ],
    spots: { kind: "volcano", loop: "lava", reach: 34 },
  },
  Tempest: {
    bed: "storm",
    step: "step in fog",
    chances: [
      { sound: "crackle", every: 1.3, at: "bolt" },
      { sound: "thunder", every: 17, volume: 2.2 },
    ],
    spots: { kind: "bolt", loop: "electric", reach: 26 },
  },
};
/** how far from you something happens, in metres */
const AROUND = [9, 24] as const;

type Loops = Partial<Record<Loop, ReturnType<typeof makeLoop>>>;
const around: Loops = {};
const placed: Loops = {};
const setAround = (name: Loop, loud: number, how?: { rate?: number; seconds?: number }) =>
  (around[name] ??= loud > 0 ? makeLoop(name, true) : undefined)?.(loud, how);

/** What hums right now, all of a kind together: a hundred drills are one sound that comes from where most of them are. */
const hums = new Map<Loop, { power: number; side: number }>();
/** Something at a place goes on. Call it every frame for as long as it does, before the ambience is updated. */
export function hum(name: Loop, at: THREE.Vector3, strength = 1, reach = 45) {
  if (!isOn()) return;
  const { near, side } = hear(at, reach);
  const power = (near * strength) ** 2;
  if (!power) return;
  const all = hums.get(name) ?? { power: 0, side: 0 };
  hums.set(name, { power: all.power + power, side: all.side + side * power });
}
function settleHums() {
  for (const [name, { power, side }] of hums) {
    placed[name] ??= makeLoop(name, false);
    placed[name]?.(Math.min(1.6, Math.sqrt(power)), { side: side / power });
  }
  for (const [name, set] of Object.entries(placed)) if (!hums.has(name as Loop)) set?.(0);
  hums.clear();
}

/** how hard the universe filters run at the end, and how much of the fog is left, both from 0 to 1 */
const end = { drive: 0, fog: 1 };
export function hearEnding(drive: number, fog: number) {
  Object.assign(end, { drive, fog });
}

/** Call every frame, after everything else has moved. */
export function updateAmbience(dt: number, player: Player, sphere: DysonSphere, isPlaying: boolean) {
  if (!isOn()) return;
  stepAway(!isPlaying);
  const { near: planet, position, high, speed, thrust, boost } = player;
  const near = 1 - smoothstep(high, 12, 110);
  const air = AIRS[planet.file.label];
  for (const { bed } of Object.values(AIRS)) setAround(bed, bed === air?.bed ? near : 0, { seconds: 0.8 });
  setAround("fog", (1 - near) * end.fog, { seconds: 0.8 });
  // loud enough to come through the song, and nearly gone when they slow down after it
  setAround("overdrive", 2 * end.drive ** 2, { rate: 0.45 + 0.7 * end.drive, seconds: 0.3 });
  setAround("jet", isPlaying ? thrust * (0.5 + 0.5 * boost) : 0, {
    rate: 0.8 + 0.35 * boost + 0.3 * smoothstep(speed, 5, 120),
  });
  setAround("rush", isPlaying ? (0.3 + 0.7 * near) * smoothstep(speed, 8, 70) : 0, {
    rate: 0.7 + 0.6 * smoothstep(speed, 8, 120),
  });
  const heat = (1 - smoothstep(position.distanceTo(SUN_AT), 170, 700)) ** 2;
  setAround("sun", heat && heat * sphere.sunAt(position), { seconds: 0.4 });
  if (air && near > 0) {
    walkOn(air.step);
    const { spots, chances } = air;
    for (const { kind, position: at } of planet.spots) if (kind === spots?.kind) hum(spots.loop, at, 1, spots.reach);
    for (const chance of chances) if (Math.random() < dt / chance.every) happen(chance, planet, position, near);
  }
  settleHums();
}
function happen({ sound, at: kind, volume = 1 }: Chance, planet: Planet, ear: THREE.Vector3, near: number) {
  const places = planet.spots.filter((spot) => spot.kind === kind).map(({ position }) => position);
  const [from, to] = AROUND;
  const place = kind
    ? places[Math.floor(Math.random() * places.length)]
    : vec()
        .randomDirection()
        .multiplyScalar(from + (to - from) * Math.random())
        .add(ear);
  if (place) playAt(sound, place, volume * near);
}
