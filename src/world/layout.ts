// Lays slabs all over a planet like broken slate: neighbours lean the same way, and each rests on the next like a roof tile.
import * as THREE from "three";
import { flatten, lerp, TAU, vec, Y } from "../math";
import { type Layer, Slab, Slabs } from "./slabs";

/** The shapes to lay, from large to small. */
export type Shapes = Record<string, Layer[]>;
export interface Laid {
  name: string;
  slab: Slab;
}
/** Where a deposit goes, and the slabs that stand up behind it so that you see it from far off: shape, how steep, how high. */
interface Landmark {
  at: THREE.Vector3;
  /** which way the slabs stand from it, as an angle */
  side: number;
  cards: [name: string, lean: number, high: number][];
}
export const LANDMARKS: Landmark[] = [
  {
    at: vec(-0.1, 0.92, 0.38),
    side: 2.5,
    cards: [
      ["slab1", 58, 6],
      ["slab1", 48, 3],
      ["slab2", 39, 1],
      ["slab3", 35, 0],
    ],
  },
  {
    at: vec(0.93, 0.15, 0.33),
    side: 2.1,
    cards: [
      ["slab2", 62, 5],
      ["slab4", 44, 2],
    ],
  },
  {
    at: vec(-0.72, -0.2, 0.67),
    side: 4.4,
    cards: [
      ["slab3", 70, 6],
      ["slab2", 52, 2],
      ["slab4", 38, 1],
    ],
  },
  {
    at: vec(-0.35, 0.25, -0.9),
    side: 1.2,
    cards: [
      ["slab1", 41, 3],
      ["slab3", 60, 4],
    ],
  },
  {
    at: vec(0.38, -0.88, -0.28),
    side: 5.5,
    cards: [
      ["slab2", 74, 7],
      ["slab3", 55, 3],
      ["slab5", 40, 1],
    ],
  },
];
/** the ground around a deposit that stays clear, in metres */
const CLEAR = 7.5;
/** how far from the first deposit you start, in metres */
const START = 15;
/** and how far that deposit lies from the middle of its slab */
const BACK = 6;
/** how many rows of slabs broke through the others */
const RIDGES = 38;
/** The regions, each with a way its slabs lean (as an angle) and how much, in degrees. */
const REGIONS: { at: THREE.Vector3; way: number; lean: number }[] = [
  { at: vec(0, 1, 0.2), way: 0.6, lean: 6 },
  { at: vec(1, 0.2, 0.4), way: 3.4, lean: 9 },
  { at: vec(-0.8, -0.1, 0.8), way: 5.2, lean: 7 },
  { at: vec(-0.5, 0.2, -0.9), way: 1.9, lean: 11 },
  { at: vec(0.5, -0.9, -0.1), way: 4.2, lean: 8 },
  { at: vec(0.7, 0, -0.8), way: 2.6, lean: 13 },
];

/** The same numbers every time. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Evenly spread directions. */
const spread = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * i + 1) / count;
    const r = Math.sqrt(1 - y * y);
    return vec(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r);
  });
/** A direction along the ground, as an angle. */
function along(up: THREE.Vector3, angle: number) {
  const east = flatten(vec(0.31, 0.17, 0.94), up).normalize();
  return east.applyAxisAngle(up, angle);
}

export function layOut(shapes: Shapes, radius: number, coreAt: (direction: THREE.Vector3) => number) {
  const random = dice(4);
  const laid: Laid[] = [];
  const slabs = new Slabs();
  const deposits: { position: THREE.Vector3; up: THREE.Vector3 }[] = [];
  /** what nothing may lie on, and how far around it, in metres */
  const clear: { position: THREE.Vector3; up: THREE.Vector3; far: number }[] = [];
  /** `lean` in degrees towards `way`: that side comes up. `turn` is how it is turned on the ground. */
  const make = (name: string, up: THREE.Vector3, high: number, way: THREE.Vector3, lean: number, turn: number) => {
    const axis = vec().crossVectors(way, up).normalize();
    const facing = up.clone().applyAxisAngle(axis, -THREE.MathUtils.degToRad(lean)).normalize();
    const rotation = new THREE.Quaternion().setFromUnitVectors(Y, facing);
    rotation.multiply(new THREE.Quaternion().setFromAxisAngle(Y, turn));
    return { name, slab: new Slab(up.clone().multiplyScalar(radius + high), rotation, shapes[name]!) };
  };
  const lay = (one: Laid) => {
    laid.push(one);
    slabs.all.push(one.slab);
  };

  LANDMARKS.forEach(({ at, side, cards }, i) => {
    const up = at.clone().normalize();
    // you start on the slab of the first deposit, so that one is larger, and the deposit lies towards the back of it
    const middle = up.clone().multiplyScalar(radius);
    if (!i) middle.addScaledVector(along(up, side), -BACK);
    middle.normalize();
    const base = make(i ? "slab3" : "slab1", middle, 1.6, along(middle, side), i ? 3 : 0, i ? random() * TAU : side);
    lay(base);
    const { position } = base.slab;
    const spot = position.clone();
    if (!i) spot.addScaledVector(flatten(along(up, side), base.slab.up).normalize(), BACK);
    deposits.push({ position: spot, up: base.slab.up });
    clear.push({ position, up: base.slab.up, far: i ? CLEAR : CLEAR + BACK });
    // like a hand of cards, one behind the other and each a bit more to the side
    const back = along(up, side);
    const aside = vec().crossVectors(up, back);
    cards.forEach(([name, lean, high], i) => {
      const place = i - (cards.length - 1) / 2;
      const foot = up
        .clone()
        .multiplyScalar(radius)
        .addScaledVector(back, 13 + i * 3)
        .addScaledVector(aside, place * 7);
      foot.normalize();
      const way = flatten(back.clone().addScaledVector(aside, place * 0.35), foot).normalize();
      lay(make(name, foot, high, way, lean, i * 2.1));
    });
  });
  /** Whether it would lie on what stays clear. */
  const isInTheWay = ({ slab }: Laid) =>
    clear.some(({ position, up, far }) => {
      if (slab.position.distanceTo(position) > 40) return false;
      const alone = new Slabs([slab]);
      return Array.from({ length: 13 }, (_, i) => i).some((i) => {
        const point = position.clone();
        if (i) point.addScaledVector(along(up, (i / 12) * TAU), far);
        return (alone.topAt(point.clone().normalize())?.far ?? 0) > point.length() - 0.05;
      });
    });

  const regionOf = (place: THREE.Vector3) => {
    const farTo = ({ at }: (typeof REGIONS)[number]) => at.clone().normalize().angleTo(place);
    return REGIONS.reduce((a, b) => (farTo(a) < farTo(b) ? a : b));
  };
  // rows of slabs that broke through, leaning like the rest of their region but far more
  for (const place of spread(RIDGES)) {
    const { way } = regionOf(place);
    const lean = lerp(22, 56, random());
    const count = 1 + Math.floor(random() * 3);
    for (let i = 0; i < count; i++) {
      const foot = place
        .clone()
        .multiplyScalar(radius)
        .addScaledVector(along(place, way), i * 4.5)
        .normalize();
      const name = Object.keys(shapes)[Math.floor(random() * 4)]!;
      const one = make(name, foot, lerp(0, 4.5, random()), along(foot, way + 0.2 * i), lean + i * 5, random() * TAU);
      if (!isInTheWay(one)) lay(one);
    }
  }

  // always a bare place next, with large slabs first
  const places = spread(2600);
  const names = Object.keys(shapes);
  const ROUNDS = [
    { names: names.slice(0, 2), apart: 16 },
    { names: names.slice(1, 4), apart: 11 },
    { names: names.slice(3, 6), apart: 8 },
  ];
  for (const round of ROUNDS) {
    const isBare = (place: THREE.Vector3) => (slabs.topAt(place)?.far ?? 0) < coreAt(place) + 0.1;
    let bare = places.filter(isBare);
    const taken = laid.map(({ slab }) => slab.position.clone());
    while (bare.length) {
      const place = bare[Math.floor(random() * bare.length)]!;
      const point = place.clone().multiplyScalar(radius);
      bare = bare.filter((other) => other !== place);
      if (taken.some((other) => other.distanceTo(point) < round.apart)) continue;
      const region = regionOf(place);
      const name = round.names[Math.floor(random() * round.names.length)]!;
      const way = along(place, region.way + (random() - 0.5) * 0.7);
      const lean = region.lean * lerp(0.6, 1.5, random());
      let one = make(name, place, lerp(0.2, 1.9, random()), way, lean, random() * TAU);
      for (let i = 1; i < 6 && isInTheWay(one); i++) one = make(name, place, 1 - i, way, lean, random() * TAU);
      if (isInTheWay(one)) continue;
      lay(one);
      taken.push(point);
      bare = bare.filter((other) => !one.slab.isTowards(other) || isBare(other));
    }
  }
  const [{ at, side }] = LANDMARKS as [Landmark];
  const up = at.clone().normalize();
  const start = up.clone().multiplyScalar(radius).addScaledVector(along(up, side), -START);
  return { laid, slabs, deposits, start };
}
