import { expect, test } from "bun:test";
import cinder from "../assets/planets/cinder.json";
import { CHARGING, COILING, COSTS, CUBING, DIGGING, FAST_DIGGING, FILTERING, MIXING, START } from "./balance";
import type { Building } from "./building/building";
import type { Structure } from "./building/structures";
import type { Dust } from "./effects";
import type { Machine } from "./machines/machine";
import { Vat } from "./machines/vat";
import { vec } from "./math";
import { type Hub, Network, type Node, type Run } from "./pipes/network";
import { Traffic } from "./pipes/traffic";
import { entriesOf, noCounts, type Resource, type Some } from "./resources";

const A_MINUTE = 60;
/** the ore deposits of the first world */
const PRISM = 12;
const ofCinder = (kind: string) => cinder.spots.filter((spot) => spot.kind === kind).length;

/** How long it takes someone quick to place a building and its pipes, and as long again to find the next deposit. A guess. */
const BUILDING = 20;
/** `adds` is what comes in each second once it stands, or goes out for good when it is less than nothing. Coils are made of what is there. */
type Step = { id: Structure["id"]; travel: number; adds: Some };
const near = (id: Step["id"], adds: Some = {}): Step => ({ id, travel: 0, adds });
const far = (id: Step["id"], travel = 1, adds: Some = {}): Step => ({ id, travel, adds });
const repeat = (times: number, steps: (i: number) => Step[]) =>
  Array.from({ length: times }, (_, i) => steps(i)).flat();
const DENSE = { dense: 1 / MIXING };
const COILS = { coil: 1 / COILING };
/** nobody makes more coils than the next building takes */
const ENOUGH = Math.max(...Object.values(COSTS).map(({ coil = 0 }: Some) => coil));
const FILTERS = 3;
/** Someone who builds out Prism and Cinder, brings a filter to every world with a bolt for each, and then goes to the sun. */
const PLAY: Step[] = [
  ...[near("mixer"), near("drill"), near("drill"), near("teleporter", DENSE)],
  ...repeat(PRISM / 2 - 1, () => [far("drill"), far("drill"), near("mixer", DENSE)]),
  ...repeat(ofCinder("volcano"), (i) => [
    far("drill", i ? 1 : 2),
    ...[near("extractor"), near("mixer"), near("teleporter", { obsidian: 1 / MIXING })],
  ]),
  ...[far("mixer", 2, COILS), near("mixer", COILS)],
  ...repeat(FILTERS, (i) => [
    ...[far("harvester", 2), near("harvester"), near("mixer", { dense: -4 / CUBING })],
    ...(i ? [] : [near("station")]),
    ...(i < 2 ? [far("station", 2)] : []),
    near("filter"),
  ]),
  far("solar", 2),
];
/** The longest time that this player has nothing to do but wait, in seconds. */
function longestIdle() {
  const bag = { ...noCounts(), ...START };
  const flow = noCounts();
  const pass = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      bag.dense += flow.dense;
      bag.obsidian += flow.obsidian;
      const coils = Math.max(0, Math.min(flow.coil, bag.dense / 4, bag.obsidian, ENOUGH - bag.coil));
      bag.coil += coils;
      bag.dense -= 4 * coils;
      bag.obsidian -= coils;
    }
  };
  let longest = 0;
  for (const { id, travel, adds } of PLAY) {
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
  }
  return longest;
}

test("what you start with gets dense ore going, and has two more drills in it", () => {
  const { mixer, drill, teleporter } = COSTS;
  expect(mixer.dense! + 4 * drill.dense! + teleporter.dense!).toBeLessThanOrEqual(START.dense!);
});

test("every volcano has a deposit, so that dense ore keeps coming from the first world", () => {
  expect(ofCinder("volcano")).toBe(ofCinder("outcrop"));
});

test("someone who builds out every world never waits for a minute", () => {
  expect(longestIdle()).toBeLessThan(A_MINUTE);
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
  const traffic = new Traffic(
    network,
    dust,
    (_, resource) => vat.counts[resource]++,
    () => {},
  );
  let made = 0;
  const play = (seconds: number) => {
    made = 0;
    for (let t = 0; t < seconds; t += 0.05) {
      traffic.update(0.05);
      const lump = vat.mix(0.05);
      if (lump === wanted) made++;
      if (lump) vat.counts[lump] = 0;
    }
  };
  play(2 * A_MINUTE); // until the pipes are full
  play(5 * A_MINUTE);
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
    isAbout(makes("obsidian", metres, DRILL, ["magma", DIGGING]), full);
  }
});
