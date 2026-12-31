import { expect, test } from "bun:test";
import cinder from "../assets/planets/cinder.json";
import tempest from "../assets/planets/tempest.json";
import {
  CHARGING,
  COILING,
  COSTS,
  CUBING,
  DIGGING,
  ELECTRIC_DIGGING,
  FAST_DIGGING,
  FILTERING,
  HEXAGON,
  MIXING,
  START,
} from "./balance";
import type { Building } from "./building/building";
import type { Structure } from "./building/structures";
import type { Dust } from "./effects";
import type { Machine } from "./machines/machine";
import { Vat } from "./machines/vat";
import { vec } from "./math";
import { type Hub, Network, type Node, type Run } from "./pipes/network";
import { Traffic } from "./pipes/traffic";
import { entriesOf, noCounts, RECIPES, type Resource, type Some } from "./resources";

const A_MINUTE = 60;
/** the ore deposits of the first world */
const PRISM = 12;
const TEMPEST = tempest.spots.filter(({ kind }) => kind === "outcrop").length;
const ofCinder = (kind: string) => cinder.spots.filter((spot) => spot.kind === kind).length;
/** the hexagons of the Dyson sphere */
const CELLS = 362;

/** How long it takes someone quick to place a building and its pipes, and as long again to find the next deposit. A guess. */
const BUILDING = 20;
/** `adds` is what comes in each second once it stands, as long as there is enough to make it of, or what goes out for good. */
type Step = { id: Structure["id"]; travel: number; adds: Some };
const near = (id: Step["id"], adds: Some = {}): Step => ({ id, travel: 0, adds });
const far = (id: Step["id"], travel = 1, adds: Some = {}): Step => ({ id, travel, adds });
const repeat = (times: number, steps: (i: number) => Step[]) =>
  Array.from({ length: times }, (_, i) => steps(i)).flat();
const DENSE = { dense: 1 / MIXING };
const COILS = { coil: 1 / COILING };
const BOLT = [far("harvester"), near("harvester"), near("mixer", { cube: 1 / CUBING })];
const FILTER = { cube: -1 / FILTERING };
/** Until the solar station is there: someone who builds out Prism and Cinder first. */
const PLAY: Step[] = [
  ...[near("mixer"), near("drill"), near("drill"), near("store", DENSE)],
  ...repeat(PRISM / 2 - 1, (i) => [
    ...[far("drill"), far("drill"), near("mixer", DENSE), near("store")],
    ...(i ? [] : [near("spaceship")]),
  ]),
  ...repeat(ofCinder("volcano"), (i) => [
    far("drill", i ? 1 : 2),
    ...[near("extractor"), near("mixer"), near("store", { obsidian: 1 / MIXING })],
  ]),
  ...[near("mixer", COILS), near("mixer", COILS)],
  ...[far("store", 2), ...BOLT, near("filter", FILTER), ...BOLT],
  ...[far("electricdrill"), near("mixer", DENSE), near("mixer", DENSE)],
  far("solar", 2),
];
/** After that, all that helps to make the hexagons. */
const SPHERE: Step[] = [
  ...repeat(2, () => [near("mixer", COILS)]),
  ...repeat(TEMPEST - 1, (i) => [far("electricdrill", i ? 1 : 2), near("mixer", DENSE), near("mixer", DENSE)]),
];
/** nobody makes more of these than the next building takes */
const enough = (resource: Resource) => Math.max(...Object.values(COSTS).map((cost: Some) => cost[resource] ?? 0));

/** How long this player has nothing to do but wait, at most, and how long it takes until the solar station and the last hexagon. */
function play() {
  const bag = { ...noCounts(), ...START };
  const flow = noCounts();
  let [time, longest, left] = [0, 0, 0];
  /** what the next building takes, which doesn't go into the sphere */
  let saved: Some = {};
  const pass = (seconds: number) => {
    for (let i = 0; i < seconds; i++, time++) {
      bag.dense += flow.dense;
      bag.obsidian += flow.obsidian;
      for (const makes of ["coil", "cube"] as const) {
        const { from } = RECIPES.find((recipe) => recipe.makes === makes)!;
        const parts = entriesOf(from).filter(([part]) => part !== "charge");
        const room = left ? Infinity : enough(makes) - bag[makes];
        const made = Math.max(0, Math.min(flow[makes], room, ...parts.map(([part, count]) => bag[part] / count)));
        bag[makes] += made;
        for (const [part, count] of parts) bag[part] -= made * count;
      }
      const hexagons = Math.max(
        0,
        Math.min(left, ...entriesOf(HEXAGON).map(([part, count]) => (bag[part] - (saved[part] ?? 0)) / count)),
      );
      left -= hexagons;
      for (const [part, count] of entriesOf(HEXAGON)) bag[part] -= hexagons * count;
    }
  };
  const build = ({ id, travel, adds }: Step) => {
    saved = COSTS[id];
    pass(travel * BUILDING);
    const cost = entriesOf(COSTS[id]);
    let idle = 0;
    for (; cost.some(([resource, count]) => bag[resource] < count); idle++) {
      if (idle > 60 * A_MINUTE) throw new Error(`never enough for the ${id}`);
      pass(1);
    }
    longest = Math.max(longest, idle);
    for (const [resource, count] of cost) bag[resource] -= count;
    pass(BUILDING);
    for (const [resource, count] of entriesOf(adds)) flow[resource] += count;
  };
  PLAY.forEach(build);
  const solar = time;
  left = CELLS;
  for (const step of SPHERE) build(step);
  saved = {};
  while (left > 0.001) pass(1);
  return { longest, solar, sphere: time - solar };
}

test("what you start with gets dense ore going, and has two more drills in it", () => {
  const { mixer, drill, store } = COSTS;
  expect(mixer.dense! + 4 * drill.dense! + store.dense!).toBeLessThanOrEqual(START.dense!);
});

test("the spaceship, which is the only way off the first world, takes less than a minute of what two drills give", () => {
  const { mixer, drill, store, spaceship } = COSTS;
  const left = START.dense! - mixer.dense! - 2 * drill.dense! - store.dense!;
  expect(Object.keys(spaceship)).toEqual(["dense"]);
  expect((spaceship.dense! - left) * MIXING).toBeLessThan(A_MINUTE);
});

test("every volcano has a deposit, so that dense ore keeps coming from the first world", () => {
  expect(ofCinder("volcano")).toBe(ofCinder("outcrop"));
});

test("someone who builds out every world never waits for a minute", () => {
  expect(play().longest).toBeLessThan(A_MINUTE);
});

test("someone quick is at the sun in under half an hour, and has a finished sphere some minutes later", () => {
  const { solar, sphere } = play();
  expect(solar).toBeLessThan(30 * A_MINUTE);
  expect(sphere).toBeGreaterThan(5 * A_MINUTE);
  expect(sphere).toBeLessThan(10 * A_MINUTE);
});

test("one bolt keeps a universe filter running", () => {
  expect(FILTERING).toBeGreaterThan(Math.max(CUBING, CHARGING));
});

type Feed = [gives: Resource, every: number];
const DRILL: Feed = ["ore", DIGGING];
/** Machines that each have a pipe to one mixing chamber. Returns how much it makes in a minute. */
function makes(wanted: Resource, metres: number, ...feeds: Feed[]) {
  const network = new Network();
  const live = { grown: Infinity, clear() {}, show() {} };
  const makePort = (building: Building, role: "in" | "out") => {
    const node = {
      kind: "port",
      role,
      building,
      at: vec(),
      up: vec(0, 1, 0),
      out: vec(1, 0, 0),
      links: [],
      goals: new Map(),
      pulse: 0,
    } as unknown as Node;
    network.nodes.add(node);
    return node;
  };
  const vat = new Vat();
  const machine = { wants: (resource, coming) => vat.wants(resource, coming) } as Machine;
  const mixer = { machine } as Building;
  for (const [gives, every] of feeds) {
    const drill = {} as Building;
    const [a, b] = [makePort(drill, "out"), makePort(mixer, "in")];
    const stops = [
      { node: a, s: 0 },
      { node: b, s: metres },
    ];
    const run = { a, b, live, line: { length: metres }, stops } as unknown as Run;
    a.links.push(run);
    b.links.push(run);
    network.runs.add(run);
    const source = { offers: (): Resource[] => [gives], every, draw() {} };
    const hub: Hub = { building: drill, ports: [a], closed: true, goals: new Map(), source, leftAt: -9, wait: 0 };
    a.hub = hub;
    network.hubs.set(drill, hub);
  }
  network.reroute();
  const dust = { puff() {} } as unknown as Dust;
  const traffic = new Traffic(network, dust, (_, resource) => vat.counts[resource]++);
  let made = 0;
  const run = (seconds: number) => {
    made = 0;
    for (let t = 0; t < seconds; t += 0.05) {
      traffic.update(0.05);
      const lump = vat.mix(0.05);
      if (lump === wanted) made++;
      if (lump) vat.counts[lump] = 0;
    }
  };
  run(2 * A_MINUTE); // until the pipes are full
  run(5 * A_MINUTE);
  return made / 5;
}

test("what keeps one mixing chamber busy, also over long pipes", () => {
  const full = A_MINUTE / MIXING;
  const isAbout = (made: number, wanted: number) => expect(Math.abs(made - wanted)).toBeLessThan(full / 20);
  for (const metres of [15, 120]) {
    isAbout(makes("dense", metres, DRILL), full / 2);
    isAbout(makes("dense", metres, DRILL, DRILL), full);
    isAbout(makes("dense", metres, DRILL, DRILL, DRILL), full);
    isAbout(makes("dense", metres, ["ore", FAST_DIGGING]), full);
    isAbout(makes("dense", metres, ["ore", ELECTRIC_DIGGING]), full);
    isAbout(makes("obsidian", metres, DRILL, ["magma", DIGGING]), full);
  }
});
