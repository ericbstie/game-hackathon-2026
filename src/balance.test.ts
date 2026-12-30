import { expect, test } from "bun:test";
import cinder from "../assets/planets/cinder.json";
import { COSTS, DIGGING, MIXING, START } from "./balance";
import type { Building } from "./building/building";
import type { Dust } from "./effects";
import type { Machine } from "./machines/machine";
import { Vat } from "./machines/vat";
import { vec } from "./math";
import { type Hub, Network, type Node, type Run } from "./pipes/network";
import { Traffic } from "./pipes/traffic";
import type { Resource, Some } from "./resources";

const A_MINUTE = 60;
/** the ore deposits of the first world */
const MARBLE = 5;
const ofCinder = (kind: string) => cinder.spots.filter((spot) => spot.kind === kind).length;
/** what this many deposits give in a minute, with enough mixing chambers */
const most = (ore: number, magma = 0): Some => {
  const each = A_MINUTE / DIGGING;
  return { obsidian: Math.min(ore, magma) * each, dense: ((ore - Math.min(ore, magma)) * each) / 2 };
};
const secondsFor = (cost: Some, income: Some) =>
  Math.max(...Object.entries(cost).map(([resource, count]) => (count / income[resource as Resource]!) * A_MINUTE));

test("what you start with is exactly a mixing chamber, two drills and a teleporter", () => {
  const { mixer, drill, teleporter } = COSTS;
  expect(mixer.dense! + 2 * drill.dense! + teleporter.dense!).toBe(START.dense!);
});

test("whatever comes next takes a minute at most, once everything before it is there", () => {
  const first = most(MARBLE);
  const both = most(MARBLE + ofCinder("outcrop"), ofCinder("volcano"));
  for (const id of ["store", "extractor", "station"] as const)
    expect(secondsFor(COSTS[id], first)).toBeLessThanOrEqual(A_MINUTE);
  for (const id of ["filter", "solar"] as const) expect(secondsFor(COSTS[id], both)).toBeLessThanOrEqual(A_MINUTE);
});

/** Drills that each have a pipe to one mixing chamber. Returns how much it makes in a minute. */
function makes(drills: number, metres: number) {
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
  const vat = new Vat(new Set<Resource>(["dense"]));
  const machine = { wants: (resource, coming) => vat.wants(resource, coming) } as Machine;
  const mixer = { machine } as Building;
  for (let i = 0; i < drills; i++) {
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
    const source = { offers: (): Resource[] => ["ore"], every: DIGGING, draw() {} };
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
      if (vat.mix(0.05)) made++;
      vat.counts.dense = 0;
    }
  };
  play(2 * A_MINUTE); // until the pipes are full
  play(5 * A_MINUTE);
  return made / 5;
}

test("a second drill doubles what a mixing chamber makes, also over long pipes, and a third adds nothing", () => {
  const full = A_MINUTE / MIXING;
  for (const metres of [15, 120]) {
    expect(Math.abs(makes(1, metres) - full / 2)).toBeLessThan(1);
    expect(Math.abs(makes(2, metres) - full)).toBeLessThan(1);
    expect(Math.abs(makes(3, metres) - full)).toBeLessThan(1);
  }
});
