// Sounds that go on: the air, the fog, what glows and what runs.
import { TAU } from "../../src/math";
import {
  bubbles,
  crumbs,
  filter,
  levelLoop,
  loop,
  mix,
  noise,
  random,
  reseed,
  rumble,
  shape,
  type Signal,
  wander,
} from "./signal";

interface Loop {
  /** how loud it is as a whole when nothing is in its way, in decibels */
  loud: number;
  make(): Signal;
}

/** seconds that a loop lasts, and that its ends lie over each other */
const LONG = 11;
const OVER = 1.5;
/** Noise in a band that never stays where it is, so that it breathes. Both ends of the loop fit. */
const breath = (low: number, high: number, pace: number, q: number, least = 0.35) =>
  shape(filter(noise(LONG + OVER), "band", wander(low, high, pace, LONG), q), wander(least, 1, pace, LONG));
/** Something heavy that turns, `pace` times a second: it pushes hardest once every turn. */
const turning = (signal: Signal, pace: number, depth: number) => {
  // a whole number of turns fits in the loop
  const turns = Math.round(pace * LONG) / LONG;
  return shape(signal, (t) => 1 - depth * (0.5 + 0.5 * Math.sin(TAU * turns * t)) ** 2);
};

const LOOPS = {
  /** the jets of your suit */
  jet: {
    loud: -27,
    make: () => mix([filter(noise(LONG + OVER), "low", 520, 0.6)], [crumbs(LONG + OVER, 160, 200, 1400, 0.9), 0, 0.12]),
  },
  /** the air along your helmet when you go fast */
  rush: { loud: -29, make: () => breath(500, 1100, 1.2, 0.5, 0.6) },
  /** thin and dry, over glass and marble */
  breeze: {
    loud: -39,
    make: () =>
      mix(
        [breath(320, 900, 0.4, 0.8)],
        [breath(1500, 3200, 0.5, 2.2, 0.05), 0, 0.3],
        [filter(rumble(LONG + OVER), "low", 110), 0, 0.25],
      ),
  },
  /** hot air that rises, over ground that never lies quite still */
  heat: {
    loud: -37,
    make: () =>
      mix(
        [shape(filter(rumble(LONG + OVER), "low", 95, 0.8), wander(0.5, 1, 0.5, LONG)), 0, 1],
        [breath(260, 620, 0.4, 0.7), 0, 1.7],
        [crumbs(LONG + OVER, wander(2, 26, 0.6, LONG), 900, 6000), 0, 0.5],
      ),
  },
  /** the wind of a storm that stands still, with a charge in the air */
  storm: {
    loud: -36,
    make: () =>
      mix(
        [breath(280, 820, 0.7, 0.9, 0.25), 0, 1.7],
        [breath(900, 1900, 0.6, 2.6, 0.05), 0, 0.25],
        [filter(rumble(LONG + OVER), "low", 130), 0, 0.7],
        [crumbs(LONG + OVER, 14, 3500, 12000), 0, 0.25],
      ),
  },
  /** the fog between the planets: nothing is near, and it presses on your ears */
  fog: {
    loud: -36,
    make: () =>
      mix(
        [shape(filter(rumble(LONG + OVER), "low", wander(70, 210, 0.3, LONG), 1), wander(0.45, 1, 0.3, LONG)), 0, 1],
        [breath(190, 460, 0.3, 1.6, 0.1), 0, 2.4],
        [breath(700, 1200, 0.3, 1.2, 0), 0, 0.3],
      ),
  },
  /** boils and roars, and is gone when the Dyson sphere shuts */
  sun: {
    loud: -29,
    make: () =>
      mix(
        [shape(filter(rumble(LONG + OVER), "low", 240, 0.7), wander(0.55, 1, 1.4, LONG)), 0, 1],
        [breath(260, 700, 1.1, 0.6, 0.4), 0, 0.8],
        [crumbs(LONG + OVER, wander(20, 130, 0.8, LONG), 250, 2600, 0.9), 0, 0.4],
      ),
  },
  /** thick, and it never cools */
  lava: {
    loud: -31,
    make: () =>
      mix(
        [shape(filter(rumble(LONG + OVER), "low", 160, 0.9), wander(0.4, 1, 1, LONG)), 0, 1.1],
        [breath(240, 520, 0.8, 1, 0.2), 0, 0.9],
        [bubbles(LONG + OVER, 90, 9, 40), 0, 0.3],
        [crumbs(LONG + OVER, 16, 700, 4000), 0, 0.35],
      ),
  },
  /** a charge that is caught in glass, or runs through a coil */
  electric: {
    loud: -35,
    make: () => {
      let [next, burst] = [0, 0];
      const often = wander(0.6, 1.8, 0.8, LONG);
      const buzz = noise(LONG + OVER).map((x, i) => {
        if (i >= next) {
          next = i + (441 * random(0.6, 1.5)) / often(i / 44100);
          burst = random(0.1, 1) ** 2;
        }
        return x * (burst *= 0.988);
      });
      return mix(
        [filter(filter(buzz, "band", 2600, 0.6), "high", 700)],
        [crumbs(LONG + OVER, 22, 2500, 11000), 0, 0.3],
      );
    },
  },
  /** a drill grinds through rock */
  drill: {
    loud: -31,
    make: () =>
      mix(
        [turning(filter(noise(LONG + OVER), "low", 230, 1), 1.9, 0.7), 0, 1.4],
        [turning(crumbs(LONG + OVER, 260, 350, 2600, 1.1), 1.9, 0.8), 0, 0.5],
        [turning(filter(noise(LONG + OVER), "band", 640, 1.3), 5.7, 0.8), 0, 0.3],
      ),
  },
  /** a mixing chamber stirs what is in it */
  mixer: {
    loud: -32,
    make: () =>
      mix(
        [turning(filter(noise(LONG + OVER), "band", wander(260, 520, 1.6, LONG), 0.9), 1.1, 0.85), 0, 0.9],
        [bubbles(LONG + OVER, 190, 3, 20), 0, 0.4],
      ),
  },
  /** a universe filter draws in the fog */
  filter: {
    loud: -31,
    make: () =>
      mix(
        [breath(380, 560, 0.5, 0.6, 0.8)],
        [turning(filter(rumble(LONG + OVER), "low", 120), 0.7, 0.4), 0, 0.7],
        [breath(2600, 3800, 0.6, 1, 0.3), 0, 0.12],
      ),
  },
  /** the engines of a ship in flight */
  ship: {
    loud: -26,
    make: () =>
      mix(
        [filter(rumble(LONG + OVER), "low", 210), 0, 1],
        [breath(300, 520, 1.4, 0.6, 0.75), 0, 0.9],
        [crumbs(LONG + OVER, 90, 250, 1800, 1), 0, 0.2],
      ),
  },
  /** every universe filter at once, driven far harder than it was made for: blades that chop the air, and housings that shake */
  overdrive: {
    loud: -16,
    make: () =>
      mix(
        [turning(filter(noise(LONG + OVER), "band", wander(420, 760, 0.8, LONG), 0.9), 27, 0.75), 0, 1],
        [turning(filter(noise(LONG + OVER), "band", 1700, 1.1), 54, 0.7), 0, 0.35],
        [turning(filter(rumble(LONG + OVER), "low", 190), 9, 0.5), 0, 0.9],
        [turning(crumbs(LONG + OVER, 170, 500, 3200, 1.6), 9, 0.8), 0, 0.3],
      ),
  },
} satisfies Record<string, Loop>;

export type LoopName = keyof typeof LOOPS;

export function makeLoops() {
  const names = Object.keys(LOOPS) as LoopName[];
  return new Map(
    names.map((name, i) => {
      reseed(777 * (i + 1));
      const { loud, make }: Loop = LOOPS[name];
      return [name, levelLoop(loop(make(), LONG, OVER), loud)] as const;
    }),
  );
}
