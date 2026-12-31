// Lays slabs all over a planet like broken slate: neighbours lean the same way, and each rests on the next like a roof tile.
import * as THREE from "three";
import type { Layer } from "../assets";
import { flatten, lerp, TAU, vec, Y } from "../math";
import { Rocks } from "./rocks";
import { Slab } from "./slabs";

/** The shapes to lay, from large to small. */
export type Shapes = Record<string, Layer[]>;
export interface Laid {
  name: string;
  slab: Slab;
}
/** Where a deposit goes, and the slabs that stand up behind it so that you see it from far off. */
interface Landmark {
  at: THREE.Vector3;
  /** which way the slabs stand from it, as an angle */
  side: number;
  /** where a large level slab to build on lies, from that side */
  yard?: number;
  /** in degrees: how far from flat, and how far to the side its top points */
  cards: { name: string; lean: number; high: number; fan: number }[];
}
const LANDMARKS: Landmark[] = [
  {
    at: vec(-0.1, 0.92, 0.38),
    side: 2.5,
    cards: [
      { name: "slab2", lean: 74, high: 10, fan: -42 },
      { name: "slab2", lean: 70, high: 14, fan: -12 },
      { name: "slab1", lean: 74, high: 12, fan: 18 },
      { name: "slab2", lean: 78, high: 11, fan: 46 },
    ],
  },
  {
    at: vec(0.42, 0.79, 0.43),
    side: 1.5,
    yard: 1.7,
    cards: [
      { name: "slab2", lean: 78, high: 15, fan: -8 },
      { name: "slab4", lean: 48, high: 2, fan: 30 },
    ],
  },
  {
    at: vec(-0.72, -0.2, 0.67),
    side: 4.4,
    yard: 3.1,
    cards: [
      { name: "slab3", lean: 70, high: 6, fan: 20 },
      { name: "slab2", lean: 52, high: 7, fan: -25 },
      { name: "slab4", lean: 38, high: 1, fan: 0 },
    ],
  },
  {
    at: vec(-0.35, 0.25, -0.9),
    side: 1.2,
    yard: 2.7,
    cards: [
      { name: "slab1", lean: 44, high: 5, fan: 12 },
      { name: "slab3", lean: 64, high: 5, fan: -30 },
    ],
  },
  {
    at: vec(0.38, -0.88, -0.28),
    side: 5.5,
    yard: 3.5,
    cards: [
      { name: "slab2", lean: 84, high: 11, fan: 0 },
      { name: "slab2", lean: 62, high: 6, fan: 28 },
      { name: "slab3", lean: 45, high: 2, fan: -20 },
    ],
  },
  {
    at: vec(0.98, -0.11, 0.18),
    side: 2.2,
    yard: 2.9,
    cards: [
      { name: "slab2", lean: 76, high: 12, fan: 14 },
      { name: "slab3", lean: 58, high: 5, fan: -28 },
    ],
  },
  {
    at: vec(-0.88, 0.47, -0.08),
    side: 0.4,
    yard: 3.3,
    cards: [
      { name: "slab2", lean: 66, high: 9, fan: -18 },
      { name: "slab1", lean: 72, high: 10, fan: 16 },
      { name: "slab4", lean: 44, high: 2, fan: 40 },
    ],
  },
  {
    at: vec(0.63, 0.39, -0.67),
    side: 3.6,
    yard: 2.6,
    cards: [
      { name: "slab3", lean: 80, high: 9, fan: -10 },
      { name: "slab2", lean: 60, high: 8, fan: 24 },
    ],
  },
  {
    at: vec(0.25, -0.5, 0.83),
    side: 5.1,
    yard: 3.4,
    cards: [
      { name: "slab2", lean: 82, high: 13, fan: 6 },
      { name: "slab4", lean: 50, high: 2, fan: -34 },
      { name: "slab3", lean: 40, high: 2, fan: 22 },
    ],
  },
  {
    at: vec(-0.67, -0.66, -0.34),
    side: 0.9,
    yard: 3,
    cards: [
      { name: "slab1", lean: 68, high: 9, fan: -20 },
      { name: "slab2", lean: 74, high: 12, fan: 12 },
    ],
  },
  {
    at: vec(-0.04, 0.29, 0.96),
    side: 1.9,
    yard: 3.2,
    cards: [
      { name: "slab2", lean: 70, high: 10, fan: 22 },
      { name: "slab3", lean: 62, high: 6, fan: -16 },
    ],
  },
  {
    at: vec(-0.01, 0.89, -0.46),
    side: 4.7,
    yard: 2.8,
    cards: [
      { name: "slab2", lean: 78, high: 12, fan: -14 },
      { name: "slab1", lean: 62, high: 8, fan: 18 },
      { name: "slab4", lean: 46, high: 2, fan: -40 },
    ],
  },
];
/** Turns the long side of a slab up. */
const TALL: Record<string, number> = { slab1: Math.PI / 2, slab2: Math.PI, slab3: Math.PI / 2, slab4: Math.PI / 2 };
/** the ground around a deposit that stays clear, in metres */
const CLEAR = 7.5;
/** how far from the first deposit you start, in metres */
const START = 15;
/** and how far that deposit lies from the middle of its slab */
const BACK = 6;
/** the slab behind that: how far, how high in metres, and how much it leans in degrees */
const STEP = { back: 18.5, high: 2.4, lean: 0 };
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
  const slabs = new Rocks();
  const deposits: { position: THREE.Vector3; up: THREE.Vector3 }[] = [];
  /** what nothing may lie on, and how far around it, in metres */
  const clear: { position: THREE.Vector3; up: THREE.Vector3; far: number }[] = [];
  /** `lean` in degrees towards `way`: that side comes up. `turn` is how it is turned on its own plane, where 0 points its x that way. */
  const make = (name: string, up: THREE.Vector3, high: number, way: THREE.Vector3, lean: number, turn: number) => {
    const axis = vec().crossVectors(way, up).normalize();
    const facing = up.clone().applyAxisAngle(axis, THREE.MathUtils.degToRad(lean));
    const ahead = flatten(way.clone(), facing).normalize();
    const basis = new THREE.Matrix4().makeBasis(ahead, facing, vec().crossVectors(ahead, facing));
    const rotation = new THREE.Quaternion().setFromRotationMatrix(basis);
    rotation.multiply(new THREE.Quaternion().setFromAxisAngle(Y, turn));
    return { name, slab: new Slab(up.clone().multiplyScalar(radius + high), rotation, shapes[name]!) };
  };
  const lay = (one: Laid) => {
    laid.push(one);
    slabs.all.push(one.slab);
  };

  /** Whether it would lie on what stays clear. */
  const isInTheWay = ({ slab }: Laid) =>
    clear.some(({ position, up, far }) => {
      if (slab.position.distanceTo(position) > 40) return false;
      const alone = new Rocks([slab]);
      return spread(90).some(({ x, z }) => {
        const point = position.clone().addScaledVector(along(up, Math.atan2(z, x)), Math.hypot(x, z) * far);
        return (alone.topAt(point.clone().normalize())?.far ?? 0) > point.length() - 0.05;
      });
    });

  LANDMARKS.forEach(({ at, side, yard }, i) => {
    const up = at.clone().normalize();
    // you start on the slab of the first deposit, so that one is larger, and the deposit lies towards the back of it
    const middle = up.clone().multiplyScalar(radius);
    if (!i) middle.addScaledVector(along(up, side), -BACK);
    middle.normalize();
    const base = make(i ? "slab3" : "slab1", middle, 2.4, along(middle, side), i ? 3 : 0, i ? random() * TAU : side);
    lay(base);
    const { position } = base.slab;
    const spot = position.clone();
    if (!i) spot.addScaledVector(flatten(along(up, side), base.slab.up).normalize(), BACK);
    deposits.push({ position: spot, up: base.slab.up });
    clear.push({ position, up: base.slab.up, far: i ? CLEAR : CLEAR + BACK });
    if (yard !== undefined) {
      const place = up
        .clone()
        .multiplyScalar(radius)
        .addScaledVector(along(up, side + yard), 21)
        .normalize();
      const one = make("slab1", place, 1.5, along(place, side), 2, random() * TAU);
      lay(one);
      clear.push({ position: one.slab.position, up: one.slab.up, far: 11 });
    }
  });
  for (const { at, side, cards } of LANDMARKS) {
    const up = at.clone().normalize();
    // like a hand of cards, one behind the other and each a bit more to the side
    const back = along(up, side);
    const aside = vec().crossVectors(up, back);
    cards.forEach(({ name, lean, high, fan }, i) => {
      const place = i - (cards.length - 1) / 2;
      const stand = (far: number) => {
        const foot = up
          .clone()
          .multiplyScalar(radius)
          .addScaledVector(back, far)
          .addScaledVector(aside, place * 6);
        foot.normalize();
        const way = flatten(back.clone().addScaledVector(aside, place * 0.15), foot).normalize();
        return make(name, foot, high, way, lean, TALL[name]! + THREE.MathUtils.degToRad(fan));
      };
      let far = 13 + i * 3;
      while (isInTheWay(stand(far)) && far < 30) far++;
      lay(stand(far));
    });
  }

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
      const one = make(name, foot, lerp(0.5, 5, random()), along(foot, way + 0.2 * i), lean + i * 5, random() * TAU);
      if (!isInTheWay(one)) lay(one);
    }
  }

  // always a bare place next, with large slabs first
  const places = spread(2600);
  const names = Object.keys(shapes);
  const ROUNDS = [
    { names: names.slice(0, 2), apart: 16, high: 0.1, under: Infinity },
    { names: names.slice(1, 4), apart: 11, high: 0.1, under: Infinity },
    { names: names.slice(3, 6), apart: 8, high: 0.1, under: Infinity },
    // the holes that are left: the core makes way for what lies this deep, and slabs that hang over a hole don't cover it
    { names: names.slice(3, 6), apart: 2.5, high: -2.5, under: 3 },
  ];
  for (const round of ROUNDS) {
    const isBare = (place: THREE.Vector3) =>
      (slabs.topAt(place, coreAt(place) + round.under)?.far ?? 0) < coreAt(place) + round.high;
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
      let one = make(name, place, lerp(1, 2.6, random()), way, lean, random() * TAU);
      for (let i = 1; i < 6 && isInTheWay(one); i++) one = make(name, place, 1.6 - i, way, lean, random() * TAU);
      if (isInTheWay(one)) continue;
      lay(one);
      taken.push(point);
      bare = bare.filter((other) => !one.slab.isTowards(other) || isBare(other));
    }
  }
  const [{ at, side }] = LANDMARKS as [Landmark];
  const up = at.clone().normalize();
  const start = up.clone().multiplyScalar(radius).addScaledVector(along(up, side), -START);
  // last, so that it moves none of the others: you don't drop out of sight when you step back
  const behind = up
    .clone()
    .multiplyScalar(radius)
    .addScaledVector(along(up, side), -START - STEP.back)
    .normalize();
  lay(make("slab1", behind, STEP.high, along(behind, side), STEP.lean, side));
  return { laid, slabs, deposits, start };
}
