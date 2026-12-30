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
import type { Resource, Some } from "./resources";

const A_MINUTE = 60;
/** the ore deposits of the first world */
const MARBLE = 5;
const ofCinder = (kind: string) => cinder.spots.filter((spot) => spot.kind === kind).length;
/** what comes out in a minute, with enough mixing chambers, when a drill on the first world takes this long for a lump */
const income = (pairs: number, every: number): Some => ({
  dense: (MARBLE * A_MINUTE) / every / 2,
  obsidian: (pairs * A_MINUTE) / DIGGING,
});
const secondsFor = (cost: Some, income: Some) =>
  Math.max(...Object.entries(cost).map(([resource, count]) => (count / income[resource as Resource]!) * A_MINUTE));

test("what you start with is exactly a mixing chamber, two drills and a teleporter", () => {
  const { mixer, drill, teleporter } = COSTS;
  expect(mixer.dense! + 2 * drill.dense! + teleporter.dense!).toBe(START.dense!);
});

test("every volcano has a deposit, so that dense ore keeps coming from the first world", () => {
  expect(ofCinder("volcano")).toBe(ofCinder("outcrop"));
});

test("whatever comes next takes a minute at most, once everything before it is there", () => {
  const steps: [Structure["id"][], Some][] = [
    [["store", "extractor"], income(0, DIGGING)],
    [["fastdrill"], income(1, DIGGING)],
    [["filter", "station", "solar"], income(ofCinder("volcano"), FAST_DIGGING)],
  ];
  for (const [ids, earned] of steps)
    for (const id of ids) expect(secondsFor(COSTS[id], earned)).toBeLessThanOrEqual(A_MINUTE);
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
  const isAbout = (made: number, wanted: number) => expect(Math.abs(made - wanted)).toBeLessThan(1);
  for (const metres of [15, 120]) {
    isAbout(makes("dense", metres, DRILL), full / 2);
    isAbout(makes("dense", metres, DRILL, DRILL), full);
    isAbout(makes("dense", metres, DRILL, DRILL, DRILL), full);
    isAbout(makes("dense", metres, ["ore", FAST_DIGGING]), full);
    isAbout(makes("obsidian", metres, DRILL, ["magma", DIGGING]), full);
  }
});
