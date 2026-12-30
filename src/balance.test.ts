import { expect, test } from "bun:test";
import cinder from "../assets/planets/cinder.json";
import { COSTS, DIGGING, FAST_DIGGING, MIXING, START } from "./balance";
import type { Building } from "./building/building";
import type { Structure } from "./building/structures";
import type { Dust } from "./effects";
import type { Machine } from "./machines/machine";
import { Vat } from "./machines/vat";
import { vec } from "./math";
import { type Hub, Network, type Node, type Run } from "./pipes/network";
import { Traffic } from "./pipes/traffic";
import type { Resource } from "./resources";

const A_MINUTE = 60;
/** the ore deposits of the first world */
const PRISM = 10;
const ofCinder = (kind: string) => cinder.spots.filter((spot) => spot.kind === kind).length;

/** How long it takes someone new to place a building and its pipes, and as long again to find the next deposit. A guess. */
const BUILDING = 60;
type Step = { id: Structure["id"]; travel: number };
const near = (id: Step["id"]): Step => ({ id, travel: 0 });
const far = (id: Step["id"], travel = 1): Step => ({ id, travel });
/** Someone who builds out Prism, then Cinder, and then goes on to the sun. */
const PLAY: Step[] = [
  ...[near("mixer"), near("drill"), near("drill"), near("teleporter")],
  ...Array.from({ length: PRISM / 2 - 1 }, () => [far("drill"), far("drill"), near("mixer")]).flat(),
  ...Array.from({ length: ofCinder("volcano") }, (_, i) => [
    far("drill", i ? 1 : 2),
    ...[near("extractor"), near("mixer"), near("teleporter")],
  ]).flat(),
  ...[near("filter"), near("station"), far("solar", 2)],
];
/** The longest time that this player has nothing to do but wait, in seconds. */
function longestIdle() {
  const bag = { dense: 0, obsidian: 0, ...START } as Record<Resource, number>;
  const stand = { drill: 0, mixer: 0, teleporter: 0 } as Record<Step["id"], number>;
  const pass = (seconds: number) => {
    const pairs = Math.max(0, stand.teleporter - 1);
    const drills = Math.min(stand.drill, PRISM);
    const mixers = Math.min(stand.mixer, PRISM / 2);
    const most = Math.min(drills / DIGGING / 2, mixers / MIXING);
    bag.dense += stand.teleporter ? most * seconds : 0;
    bag.obsidian += (pairs * seconds) / DIGGING;
  };
  let longest = 0;
  for (const { id, travel } of PLAY) {
    pass(travel * BUILDING);
    const cost = Object.entries(COSTS[id]) as [Resource, number][];
    let idle = 0;
    for (; cost.some(([resource, count]) => bag[resource] < count); idle++) {
      if (idle > 60 * A_MINUTE) throw new Error(`never enough for the ${id}`);
      pass(1);
    }
    longest = Math.max(longest, idle);
    for (const [resource, count] of cost) bag[resource] -= count;
    pass(BUILDING);
    stand[id] = (stand[id] ?? 0) + 1;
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

// At this speed that is a minute and a half before the second mixer. Eric is trying out whether that is too long.
test.failing("someone who builds out every world never waits for a minute", () => {
  expect(longestIdle()).toBeLessThan(A_MINUTE);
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
