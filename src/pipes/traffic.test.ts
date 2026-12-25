import { expect, test } from "bun:test";
import type { Building } from "../building/building";
import type { Dust } from "../effects";
import { TAKES } from "../machines/machine";
import { vec } from "../math";
import type { Resource, Sieve } from "../resources";
import { type Hub, Network, type Node, type Run } from "./network";
import { Traffic } from "./traffic";

/** A tank that sends ore and obsidian through one pipe to another tank. */
function setUp() {
  const network = new Network();
  const live = { grown: Infinity, clear() {}, show() {} };
  const makeTank = () => {
    const sieves = { in: new Set<Resource>() as Sieve, out: new Set<Resource>() as Sieve };
    return { machine: { sieves, wants: () => TAKES } } as unknown as Building;
  };
  const [from, to] = [makeTank(), makeTank()];
  const makePort = (building: Building, role: "in" | "out") => {
    const node: Node = {
      kind: "port",
      role,
      building,
      planet: undefined!,
      at: vec(),
      up: vec(0, 1, 0),
      out: vec(1, 0, 0),
      links: [],
      goals: new Map(),
      pulse: 0,
    };
    network.nodes.add(node);
    return node;
  };
  const [exit, entry] = [makePort(from, "out"), makePort(to, "in")];
  const stops = [
    { node: exit, s: 0 },
    { node: entry, s: 13 },
  ];
  const run = { a: exit, b: entry, live, line: { length: 13 }, stops } as unknown as Run;
  exit.links.push(run);
  entry.links.push(run);
  network.runs.add(run);
  const source = { offers: (): Resource[] => ["ore", "obsidian"], every: 0.5, draw() {} };
  const hub: Hub = { building: from, ports: [exit], closed: true, goals: new Map(), source, leftAt: -9, wait: 0 };
  exit.hub = hub;
  network.hubs.set(from, hub);
  network.reroute();
  const arrived: Resource[] = [];
  let spilled = 0;
  const dust = { puff: () => spilled++ } as unknown as Dust;
  const traffic = new Traffic(
    network,
    dust,
    (_, resource) => arrived.push(resource),
    () => {},
  );
  const play = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) traffic.update(0.05);
  };
  return { traffic, play, arrived, from: from.machine!.sieves!, to: to.machine!.sieves!, spilled: () => spilled };
}

test("only sends what the filter of the exit lets out", () => {
  const { play, arrived, from } = setUp();
  from.out.add("obsidian");
  play(5);
  expect(new Set(arrived)).toEqual(new Set(["obsidian"]));
});

test("only sends what the filter of the entry lets in, and nothing when they have nothing in common", () => {
  const { play, arrived, from, to } = setUp();
  to.in.add("obsidian");
  play(5);
  expect(new Set(arrived)).toEqual(new Set(["obsidian"]));
  const other = setUp();
  other.to.in.add("obsidian");
  other.from.out.add("ore");
  other.play(5);
  expect(other.arrived).toEqual([]);
  expect(from.out.size).toBe(0);
});

test("what is on its way when the filter changes doesn't get past it", () => {
  const { traffic, play, arrived, to, spilled } = setUp();
  play(1);
  to.in.add("magma");
  traffic.reconsider();
  play(5);
  expect(arrived).toEqual([]);
  expect(spilled()).toBeGreaterThan(0);
});
