// What everything sounds like: things that are struck, scraped, blown and poured, and no notes. Each is made a few times over,
// so that you never hear the same one twice in a row.
import { clamp, TAU } from "../../src/math";
import {
  bubbles,
  crumbs,
  echo,
  filter,
  hit,
  level,
  mix,
  noise,
  random,
  RATE,
  reseed,
  rumble,
  shape,
  type Signal,
  strike,
  swell,
} from "./signal";

interface Effect {
  /** how loud it is close by, in decibels */
  loud: number;
  /** how many different ones there are */
  takes?: number;
  make(): Signal;
}

const air = (seconds: number, from: number, to: number, attack: number, fall: number, q = 0.8) =>
  shape(
    filter(noise(seconds), "band", (t) => from * (to / from) ** (t / seconds), q),
    hit(attack, fall),
  );
/** Something heavy meets the ground. */
const thud = (deep: number, fall: number) =>
  mix(
    [
      shape(
        filter(noise(fall * 7), "low", (t) => deep + deep * 5 * Math.exp(-t / 0.018), 1.1),
        hit(0.002, fall),
      ),
      0,
      5,
    ],
    [strike("stone", deep * 1.4, 900, 10), 0, 0.5],
  );
/** A blow so deep that you feel it: it drops to `deep` Hz at once, and is driven so hard that small speakers have it too. */
function boom(deep: number, fall: number) {
  let phase = 0;
  const swing = noise(fall * 6).map((_, i) => {
    phase += (TAU * deep * (1 + 1.7 * Math.exp(-i / RATE / 0.03))) / RATE;
    return Math.sin(phase);
  });
  return shape(swing, hit(0.003, fall)).map((x) => Math.tanh(x * 2.6));
}
const gravel = (seconds: number, pace: number, fall: number, from = 1200, to = 7000) =>
  crumbs(seconds, (t) => pace * Math.exp(-t / fall), from, to);
/** Two pieces of metal that take hold of each other. */
const latch = (low: number, hard: number) =>
  mix(
    [strike("machine", low, hard), 0, 1],
    [strike("machine", low * 1.37, hard * 0.8), random(0.035, 0.055), 0.8],
    [air(0.05, 3200, 1800, 0.002, 0.012), 0, 0.3],
  );
const sparks = (seconds: number, pace: number, fall: number) =>
  crumbs(seconds, (t) => pace * Math.exp(-t / fall), 1800, 11000, 1.4);
/** Electricity that jumps: bursts of noise that come and go a hundred times a second, and never quite evenly. */
function arc(seconds: number, fall: number) {
  let [next, burst] = [0, 0];
  const buzz = noise(seconds).map((x, i) => {
    if (i >= next) {
      next = i + 441 * random(0.55, 1.5);
      burst = random(0.2, 1);
    }
    return x * (burst *= 0.985);
  });
  return shape(
    filter(filter(buzz, "high", 900), "low", (t) => 9000 * Math.exp(-t / (fall * 3)) + 900),
    hit(0.001, fall),
  );
}
const footstep = (scuff: Signal, heel: number) =>
  mix([shape(filter(noise(0.09), "low", heel, 1), hit(0.003, 0.018)), 0, 2.2], [scuff, 0.012, 1]);

const EFFECTS = {
  // the tool
  equip: {
    loud: -27,
    make: () => mix([air(0.16, 500, 1500, 0.05, 0.05), 0, 0.7], [latch(520, 3200), 0.1, 0.5]),
  },
  open: {
    loud: -31,
    make: () => mix([air(0.24, 400, 2600, 0.09, 0.05), 0, 1], [sparks(0.2, 160, 0.1), 0.03, 0.3]),
  },
  close: {
    loud: -33,
    make: () => mix([air(0.17, 1900, 350, 0.02, 0.045), 0, 1], [strike("wood", 300, 1100, 6), 0.09, 0.3]),
  },
  tick: {
    loud: -38,
    takes: 6,
    make: () => strike("wood", random(900, 1050), 4200, 6),
  },
  select: {
    loud: -29,
    takes: 3,
    make: () => mix([strike("wood", 620, 3000, 8), 0, 0.7], [strike("machine", 430, 2600, 9), 0.07, 1]),
  },
  valid: {
    loud: -34,
    takes: 3,
    make: () => mix([strike("wood", 480, 2400, 7), 0, 1], [air(0.05, 900, 2200, 0.02, 0.012), 0, 0.3]),
  },
  deny: {
    loud: -26,
    takes: 3,
    make: () => mix([strike("wood", 118, 520, 9), 0, 1], [strike("wood", 104, 460, 9), 0.13, 0.9]),
  },
  place: {
    loud: -17,
    takes: 4,
    make: () =>
      mix(
        [thud(62, 0.075), 0, 1],
        [strike("machine", 135, 1500, 20), 0.004, 0.75],
        [strike("machine", 330, 2600), 0.085, 0.3],
        [strike("machine", 410, 2300), 0.15, 0.17],
        [gravel(0.6, 420, 0.13), 0.02, 0.35],
        // what held it up lets go of its air
        [
          shape(
            filter(noise(0.9), "high", (t) => 2600 + 2400 * t),
            hit(0.06, 0.2),
          ),
          0.2,
          0.05,
        ],
      ),
  },
  charge: {
    loud: -25,
    make: () =>
      mix(
        [
          shape(
            filter(noise(0.8), "band", (t) => 300 + 2600 * t ** 2, 1.4),
            (t) => clamp(t / 0.7, 0, 1) ** 2 * (t < 0.72 ? 1 : 0),
          ),
          0,
          1,
        ],
        [crumbs(0.75, (t) => 40 + 700 * t ** 2, 1500, 9000), 0, 0.5],
      ),
  },
  remove: {
    loud: -21,
    takes: 3,
    make: () =>
      mix(
        [latch(260, 1900), 0, 0.8],
        [
          shape(
            filter(noise(0.4), "band", (t) => 260 + 2300 * t ** 1.5, 0.9),
            swell(0.36, 2),
          ),
          0.05,
          0.9,
        ],
        [thud(80, 0.04), 0.33, 0.5],
        [gravel(0.5, 260, 0.14), 0.3, 0.4],
      ),
  },
  /** what comes next can be built: the hologram over the tool flickers on */
  offer: {
    loud: -29,
    make: () =>
      mix(
        [arc(0.05, 0.02), 0, 0.5],
        [arc(0.07, 0.03), 0.11, 0.7],
        [shape(filter(noise(0.8), "band", 2400, 0.8), swell(0.7)), 0.16, 0.35],
        [sparks(0.6, 90, 0.3), 0.18, 0.35],
      ),
  },
  // pipes
  clunk: {
    loud: -23,
    takes: 5,
    make: () => mix([strike("machine", 270, 2300, 14), 0, 1], [thud(120, 0.014), 0, 0.25]),
  },
  set: {
    loud: -21,
    takes: 3,
    make: () =>
      mix([thud(78, 0.045), 0, 1], [strike("machine", 210, 1400), 0.005, 0.5], [gravel(0.3, 240, 0.08), 0.01, 0.4]),
  },
  join: {
    loud: -20,
    takes: 3,
    make: () => mix([latch(240, 2700), 0, 1], [strike("steel", 610, 3600, 12), 0.045, 0.22], [thud(110, 0.02), 0, 0.3]),
  },
  /** a valve opens, and it starts to flow */
  linked: {
    loud: -24,
    takes: 3,
    make: () =>
      mix(
        [strike("machine", 340, 1800, 10), 0, 0.5],
        [
          shape(
            filter(noise(1.1), "band", (t) => 380 + 900 * Math.exp(-t / 0.2), 0.8),
            hit(0.12, 0.28),
          ),
          0.07,
          1,
        ],
        [bubbles(0.7, 40, 2.5, 13), 0.12, 0.2],
      ),
  },
  pump: {
    loud: -26,
    takes: 6,
    make: () =>
      mix(
        [
          shape(
            filter(noise(0.26), "low", (t) => 130 + 520 * Math.exp(-t / 0.05), 0.9),
            hit(0.02, 0.05),
          ),
          0,
          1.6,
        ],
        [strike("machine", 190, 700, 8), 0, 0.35],
        [air(0.14, 2600, 1100, 0.03, 0.035), 0.05, 0.12],
      ),
  },
  gulp: {
    loud: -26,
    takes: 6,
    make: () =>
      mix(
        [bubbles(0.2, 12, 5, 24), 0, 0.7],
        [
          shape(
            filter(noise(0.3), "low", (t) => 210 + 260 * Math.sin(t * 14) ** 2, 1.4),
            hit(0.03, 0.07),
          ),
          0,
          1.4,
        ],
      ),
  },
  spill: {
    loud: -25,
    takes: 4,
    make: () =>
      mix(
        [air(0.3, 1500, 420, 0.01, 0.07), 0, 0.7],
        [bubbles(0.3, 14, 2.5, 10), 0.01, 0.6],
        [gravel(0.45, 120, 0.12), 0.08, 0.3],
      ),
  },
  // tanks
  splash: {
    loud: -25,
    takes: 6,
    make: () =>
      mix(
        [air(0.3, 1500, 500, 0.006, 0.06), 0, 0.6],
        [bubbles(0.35, 34, 1.6, 12, (k) => k * k), 0.015, 0.8],
        [bubbles(0.12, 4, 14, 26), 0.03, 0.6],
      ),
  },
  hatch: {
    loud: -24,
    make: () =>
      mix(
        [latch(230, 1900), 0, 0.8],
        [air(0.4, 900, 2600, 0.03, 0.1), 0.07, 0.35],
        [strike("steel", 330, 1300, 12), 0.2, 0.2],
      ),
  },
  shut: {
    loud: -23,
    make: () =>
      mix(
        [air(0.16, 1600, 500, 0.05, 0.05), 0, 0.3],
        [thud(95, 0.03), 0.1, 0.7],
        [strike("machine", 200, 1600, 14), 0.1, 0.8],
      ),
  },
  // stations and ships
  /** a ship comes down: the engine roars up, and is cut when it stands */
  descend: {
    loud: -19,
    make: () =>
      mix(
        [
          shape(
            filter(noise(4.6), "band", (t) => 260 + 620 * Math.sin((Math.PI * t) / 4.6), 0.6),
            swell(4.4, 1.3),
          ),
          0,
          0.8,
        ],
        [shape(filter(rumble(4.6), "low", 170), swell(4.4, 1.1)), 0, 1.5],
        [crumbs(4.2, (t) => 60 + 140 * t, 300, 2200, 1), 0, 0.12],
        [shape(filter(noise(1.1), "high", 2800), hit(0.05, 0.25)), 4, 0.1],
      ),
  },
  /** it takes off: valves, a blast, and gone */
  launch: {
    loud: -18,
    make: () =>
      mix(
        [latch(190, 1500), 0, 0.5],
        [shape(filter(noise(0.6), "high", 2400), hit(0.08, 0.14)), 0.06, 0.12],
        [thud(48, 0.16), 0.45, 0.9],
        [
          shape(
            filter(noise(4.6), "band", (t) => 240 + 1000 * (t / 4.6) ** 1.6, 0.6),
            hit(0.35, 1.3),
          ),
          0.45,
          0.9,
        ],
        [shape(filter(rumble(4.6), "low", 200), hit(0.2, 1.1)), 0.45, 1.6],
        [gravel(1.6, 380, 0.5, 700, 5000), 0.5, 0.3],
      ),
  },
  dock: {
    loud: -19,
    make: () =>
      echo(
        mix(
          [thud(70, 0.06), 0, 0.8],
          [strike("steel", 118, 1300, 22), 0, 0.7],
          [latch(270, 2100), 0.32, 0.5],
          [shape(filter(noise(0.8), "high", 2200), hit(0.03, 0.18)), 0.42, 0.07],
        ),
        0.7,
        0.12,
      ),
  },
  unload: {
    loud: -26,
    takes: 4,
    make: () =>
      mix(
        [strike("machine", 230, 1200, 10), 0, 0.6],
        [thud(105, 0.03), 0.01, 0.6],
        [air(0.2, 700, 1500, 0.05, 0.05), 0.02, 0.3],
      ),
  },
  // the harvester
  /** a bead of lightning is drawn out of the bolt */
  zap: {
    loud: -30,
    takes: 6,
    make: () =>
      mix(
        [arc(0.12, random(0.012, 0.025)), 0, 1],
        [arc(0.09, 0.014), random(0.03, 0.06), 0.6],
        [sparks(0.2, 120, 0.06), 0.01, 0.3],
      ),
  },
  /** its press comes down and stops dead */
  press: {
    loud: -21,
    takes: 4,
    make: () =>
      mix(
        [thud(62, 0.05), 0, 1],
        [strike("machine", 118, 900, 16), 0, 0.8],
        [shape(filter(noise(0.4), "high", 3000), hit(0.03, 0.09)), 0.07, 0.07],
      ),
  },
  /** the finished charge shoots out, and the press goes up again */
  discharge: {
    loud: -20,
    takes: 4,
    make: () =>
      mix(
        [arc(0.35, 0.07), 0, 1],
        [thud(74, 0.05), 0, 0.7],
        [sparks(0.5, 260, 0.13), 0.02, 0.4],
        [
          shape(
            filter(noise(0.6), "band", (t) => 500 + 1500 * t, 0.8),
            swell(0.5),
          ),
          0.18,
          0.2,
        ],
      ),
  },
  // the end
  /** the big lever comes down into its jaws */
  throw: {
    loud: -13,
    make: () =>
      echo(
        mix(
          [thud(52, 0.09), 0, 1],
          [strike("steel", 88, 1700, 26), 0, 0.9],
          [strike("steel", 215, 3200, 18), 0.012, 0.35],
          [strike("machine", 160, 1500), 0.13, 0.4],
          [arc(0.35, 0.08), 0.02, 0.5],
          [sparks(1, 320, 0.25), 0.03, 0.35],
        ),
        1.4,
        0.13,
      ),
  },
  /** one hexagon falls shut, and it is big */
  shutter: {
    loud: -21,
    takes: 6,
    make: () =>
      echo(
        mix([thud(74, 0.045), 0, 1], [strike("steel", 96, 950, 18), 0, 0.5], [air(0.14, 900, 350, 0.05, 0.03), 0, 0.3]),
        1.1,
        0.12,
        1300,
      ),
  },
  /** and the weight of it. They are so many at first that it is one big rumble, and later you hear each of them land. */
  slam: {
    loud: -13,
    takes: 6,
    make: () =>
      echo(
        mix(
          [boom(random(38, 46), 0.17), 0, 1],
          [thud(52, 0.09), 0, 0.5],
          [shape(filter(rumble(1.1), "low", 120), hit(0.02, 0.3)), 0, 1.2],
          [strike("steel", 62, 480, 20), 0, 0.35],
        ),
        1.3,
        0.1,
        700,
      ),
  },
  /** and then the last one, with all of space behind it */
  blackout: {
    loud: -9,
    make: () =>
      echo(
        mix(
          [boom(31, 0.5), 0, 1.1],
          [thud(38, 0.24), 0, 1],
          [strike("steel", 47, 520, 28), 0, 0.8],
          [
            shape(
              filter(rumble(3), "low", (t) => 40 + 200 * Math.exp(-t / 0.5)),
              hit(0.02, 0.8),
            ),
            0,
            2,
          ],
          [gravel(1.8, 90, 0.6, 300, 1800), 0.1, 0.25],
        ),
        4.5,
        0.2,
        900,
      ),
  },
  // moving about
  "step on stone": {
    loud: -33,
    takes: 6,
    make: () =>
      footstep(
        mix([strike("stone", random(230, 300), 1700, 9), 0, 0.8], [gravel(0.1, 160, 0.03, 2000, 7000), 0.01, 0.3]),
        260,
      ),
  },
  "step on ash": {
    loud: -32,
    takes: 6,
    make: () => footstep(shape(crumbs(0.18, 900, 700, 5200, 1.2), swell(0.15, 1.2)), 190),
  },
  "step in fog": {
    loud: -34,
    takes: 6,
    make: () =>
      footstep(
        mix([air(0.2, 700, 380, 0.04, 0.05, 0.6), 0, 0.7], [strike("glass", random(700, 900), 1900, 6), 0.02, 0.1]),
        210,
      ),
  },
  jump: {
    loud: -31,
    takes: 3,
    make: () => mix([air(0.2, 420, 900, 0.03, 0.05), 0, 1], [gravel(0.12, 200, 0.04, 900, 4000), 0, 0.4]),
  },
  land: {
    loud: -19,
    takes: 4,
    make: () => mix([thud(66, 0.06), 0, 1], [gravel(0.45, 380, 0.1, 800, 5000), 0.01, 0.45]),
  },
  ignite: {
    loud: -22,
    takes: 3,
    make: () =>
      mix(
        [thud(70, 0.06), 0, 0.6],
        [
          shape(
            filter(noise(0.8), "low", (t) => 250 + 1300 * Math.exp(-t / 0.14), 0.8),
            hit(0.025, 0.17),
          ),
          0,
          1.3,
        ],
        [crumbs(0.4, 220, 500, 3000, 1.2), 0, 0.25],
      ),
  },
  /** a hexagon of the sphere, still thin as glass, takes its place */
  pane: {
    loud: -29,
    takes: 6,
    make: () =>
      mix(
        [strike("glass", random(620, 860), 5200, 24, 0.3), 0, 1],
        [thud(140, 0.016), 0, 0.4],
        [air(0.2, 1200, 3800, 0.09, 0.03), 0, 0.3],
      ),
  },
  // what a world does by itself
  /** the glass and marble of Prism work in the warmth of the sun */
  creak: {
    loud: -36,
    takes: 5,
    make: () =>
      echo(
        mix(
          ...Array.from({ length: Math.floor(random(2, 6)) }, (_, i): [Signal, number, number] => [
            strike(i % 2 ? "glass" : "stone", random(420, 1500), 4200, 16, 0.3),
            i * random(0.04, 0.16),
            random(0.3, 1),
          ]),
        ),
        1.3,
        0.16,
      ),
  },
  /** a thick bubble of lava bursts */
  blub: {
    loud: -31,
    takes: 5,
    make: () =>
      mix(
        [bubbles(0.35, 9, 13, 42), 0, 0.7],
        [
          shape(
            filter(noise(0.5), "low", (t) => 170 + 420 * Math.exp(-t / 0.03), 1.2),
            hit(0.012, 0.09),
          ),
          0.18,
          1.6,
        ],
        [gravel(0.5, 70, 0.2, 700, 3500), 0.2, 0.35],
      ),
  },
  /** stones come loose somewhere */
  rockfall: {
    loud: -36,
    takes: 4,
    make: () =>
      echo(
        mix(
          ...Array.from({ length: Math.floor(random(5, 12)) }, (_, i): [Signal, number, number] => [
            strike("stone", random(150, 520), 1500, 9),
            0.09 * i ** 1.15 + random(0, 0.07),
            random(0.2, 1) / (1 + i * 0.1),
          ]),
          [gravel(1.6, 90, 0.6, 700, 4000), 0.1, 0.5],
        ),
        1,
        0.14,
        1500,
      ),
  },
  /** far away, and it rolls on: a few claps that arrive after each other, each duller than the last */
  thunder: {
    loud: -27,
    takes: 5,
    make: () => {
      const claps = Array.from({ length: Math.floor(random(4, 8)) }, (_, i): [Signal, number, number] => {
        const deep = random(120, 420) / (1 + i * 0.25);
        return [
          shape(
            filter(rumble(2), "low", (t) => 60 + deep * Math.exp(-t / 0.6)),
            hit(random(0.02, 0.25), random(0.25, 0.8)),
          ),
          i * random(0.2, 0.6),
          random(0.4, 1),
        ];
      });
      return echo(mix(...claps), 2.6, 0.16, 800);
    },
  },
  /** charge that jumps inside the glass of a bolt */
  crackle: {
    loud: -35,
    takes: 5,
    make: () =>
      mix(
        ...Array.from({ length: Math.floor(random(2, 5)) }, (): [Signal, number, number] => [
          arc(0.2, random(0.015, 0.05)),
          random(0, 0.35),
          random(0.3, 1),
        ]),
        [sparks(0.5, 60, 0.3), 0, 0.5],
      ),
  },
} satisfies Record<string, Effect>;

export type EffectName = keyof typeof EFFECTS;

/** Makes every sound there is. That takes a moment, so do it while the game loads. */
export function makeEffects() {
  const names = Object.keys(EFFECTS) as EffectName[];
  return new Map(
    names.map((name, i) => {
      const { loud, takes = 1, make }: Effect = EFFECTS[name];
      reseed(1000 * (i + 1));
      return [name, Array.from({ length: takes }, () => level(make(), loud))] as const;
    }),
  );
}
