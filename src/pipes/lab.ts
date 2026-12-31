// Pipes without a world around them, to test what travels through them.
import type { Building } from "../building/building";
import type { Role } from "../building/structures";
import type { Dust } from "../effects";
import { FULL, type Source, TAKES } from "../machines/machine";
import { vec } from "../math";
import type { Resource, Sieve } from "../resources";
import { type Hub, Network, type Node, type Run } from "./network";
import { Traffic } from "./traffic";

/** Something that makes resources, or keeps them, or both. */
export interface Rig {
  building: Building;
  ports: Node[];
  sieves: { in: Sieve; out: Sieve };
  /** everything that ever came in, in order */
  got: Resource[];
}

export class Lab {
  readonly network = new Network();
  readonly traffic: Traffic;
  readonly spilled: Node[] = [];
  private readonly rigs = new Map<Building, Rig>();

  constructor() {
    // only its ends are where they are, so a puff there tells which of them it is
    const puff = (at: Node["at"]) => {
      const node = [...this.network.nodes].find((one) => one.at === at);
      if (node) this.spilled.push(node);
    };
    this.traffic = new Traffic(
      this.network,
      { puff } as unknown as Dust,
      (building, resource) => this.rigs.get(building)!.got.push(resource),
      () => {},
    );
  }

  node(parts: Partial<Node> = {}) {
    const node: Node = {
      kind: "end",
      planet: undefined!,
      at: vec(),
      up: vec(0, 1, 0),
      out: vec(1, 0, 0),
      links: [],
      goals: new Map(),
      pulse: 0,
      ...parts,
    };
    this.network.nodes.add(node);
    return node;
  }
  private rig(roles: Role[], room: number, source?: Partial<Source>) {
    const sieves = { in: new Set<Resource>(), out: new Set<Resource>() };
    const got: Resource[] = [];
    const wants = (_: Resource, coming: Resource[]) => (got.length + coming.length < room ? TAKES : FULL);
    const building = { machine: { sieves, wants } } as unknown as Building;
    const ports = roles.map((role) => this.node({ kind: "port", role, building }));
    const rig: Rig = { building, ports, sieves, got };
    this.rigs.set(building, rig);
    if (source) {
      const outputs = ports.filter(({ role }) => role !== "in");
      const closed = outputs[0]!.role === "out";
      const full = { offers: () => [], every: 1, draw() {}, ...source };
      const hub: Hub = { building, ports: outputs, closed, goals: new Map(), source: full, leftAt: -9, wait: 0 };
      for (const port of outputs) port.hub = hub;
      this.network.hubs.set(building, hub);
    }
    return rig;
  }
  /** Makes one of these every so many seconds. Pipes can go through it, as through a drill. */
  drill(every = 2.4, ...gives: Resource[]) {
    return this.rig(["through", "through"], 0, { offers: () => (gives.length ? gives : ["ore"]), every });
  }
  /** Takes things in, and has one way out for what it makes itself. */
  mixer() {
    return this.rig(["in", "out"], Infinity, {});
  }
  /** Keeps up to `room` of what comes in at any of its entries. */
  tank(entries = 1, room = Infinity) {
    return this.rig(Array<Role>(entries).fill("in"), room);
  }
  pipe(a: Node, b: Node, length = 13) {
    const live = { grown: Infinity, clear() {}, show() {} };
    const stops = [
      { node: a, s: 0 },
      { node: b, s: length },
    ];
    const run = { a, b, live, line: { length }, stops } as unknown as Run;
    a.links.push(run);
    b.links.push(run);
    this.network.runs.add(run);
    this.changed();
    return run;
  }
  /** Somewhere on the side of a pipe where another one can branch off. */
  tee(run: Run, s: number) {
    const tee = this.node({ kind: "tee", links: [run] });
    run.stops.push({ node: tee, s });
    run.stops.sort((x, y) => x.s - y.s);
    return tee;
  }
  /** What is in a pipe: how far along it, and which way it goes. */
  lumpsIn(run: Run) {
    return this.traffic.inPipe(run).map((lump) => {
      const { s, from, to } = lump.trip!;
      return { lump, s, way: Math.sign(to - from) };
    });
  }
  changed() {
    this.network.reroute();
    this.traffic.reconsider();
  }
  /** `look` is called after every frame. */
  play(seconds: number, look = () => {}) {
    for (let t = 0; t < seconds; t += 0.05) {
      this.traffic.update(0.05);
      look();
    }
  }
}
