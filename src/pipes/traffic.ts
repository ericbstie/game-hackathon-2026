// What travels through the pipes.
import type * as THREE from "three";
import type { Building } from "../building/building";
import type { Dust } from "../effects";
import { FULL, IF_NEEDED, TAKES } from "../machines/machine";
import { clamp, vec } from "../math";
import { COLOURS, LIGHTS, passes, type Resource } from "../resources";
import { playAt } from "../sound";
import { along } from "./line";
import { type Goal, type Hub, type Network, type Node, type Run, type Step, type Way, wayTo } from "./network";

/** metres a second */
const SPEED = 6.5;
/** seconds between any two lumps that leave a machine, and how long one takes to get through it */
const APART = 0.38;
const THROUGH = 0.45;
/** how often a machine with nowhere to send things looks again */
const EAGER = 0.35;
/** Metres between two lumps that go the same way through a pipe, so that you can tell them apart. */
const GAP = 1.5;
/** How much slower a lump goes while it is closer than that, and how many seconds it waits at most to join a busy pipe. It
 * never stops for good, or a full ring of pipes would never move again. */
const SLOW = 0.5;
const PATIENCE = 0.8;
/** seconds that a pipe remembers which way something wanted to go through it */
const MEMORY = 30;
/** how much something wants to run out of an open end: more than into what is full */
const OPEN = (IF_NEEDED + TAKES) / 2;

type Stop = Node | Hub;
type Trip = Extract<Step, { run: Run }> & { s: number };
interface Lump {
  resource: Resource;
  goal: Goal | null;
  /** seconds since it left a machine */
  born: number;
  /** seconds that it has been waiting to join another pipe */
  held: number;
  trip?: Trip;
  /** or it is inside a machine, for this many more seconds */
  inside?: { hub: Hub; wait: number };
  /** the pipe before this one, where its tail still shows */
  last?: { run: Run; s: number; direction: number };
  gone?: boolean;
}
/** When it was last a resource's turn to go from one stop to the next. */
interface Use {
  /** counts up, so they take turns */
  turn: number;
  at: number;
}
/** Where something goes, and where it would have gone if that wasn't against the flow. */
interface Choice {
  way: Way;
  wanted: Way;
}
const directionOf = ({ from, to }: Pick<Trip, "from" | "to">) => Math.sign(to - from);

export class Traffic {
  private lumps: Lump[] = [];
  /** the lumps in each pipe */
  private readonly inside = new Map<Run, Lump[]>();
  private readonly uses = new WeakMap<Stop, Map<Stop, Partial<Record<Resource, Use>>>>();
  private turns = 0;
  private time = 0;

  constructor(
    private readonly network: Network,
    private readonly dust: Dust,
    /** Something got where it is used. */
    private readonly onArrive: (building: Building, resource: Resource, node: Node) => void,
    /** A machine pushed something out. */
    private readonly onPump: (building: Building) => void,
  ) {}

  /** After pipes changed: what can't get where it was going any more looks again at the first stop it comes to. */
  reconsider() {
    for (const lump of this.lumps) {
      const { trip, goal } = lump;
      if (goal?.building && !passes(goal.building.machine!.sieves?.in, lump.resource)) lump.goal = null;
      if (!trip) continue;
      const direction = directionOf(trip);
      const next = trip.run.stops
        .filter(({ s }) => (s - trip.s) * direction > 1e-3)
        .sort((a, b) => (a.s - b.s) * direction)[0];
      if (next) Object.assign(trip, { to: next.s, node: next.node });
    }
  }
  inPipe(run: Run) {
    return this.lumps.filter(({ trip }) => trip?.run === run);
  }
  /** Lets everything in a pipe spill out of it. */
  empty(run: Run) {
    for (const lump of this.inPipe(run)) {
      const { at, up } = along(run.line, lump.trip!.s);
      this.spill(lump, at, up);
    }
  }
  forget(hub: Hub) {
    this.lumps = this.lumps.filter((lump) => lump.inside?.hub !== hub);
  }

  /**
   * Where something goes from here. Wherever pipes part it takes turns between the ways that lead to something that takes it, or
   * else to an open end. Something that is `moving` has to go somewhere, even when that is full, but never past a filter.
   */
  private choose(stop: Stop, resource: Resource, moving: boolean): Choice | null {
    let most = IF_NEEDED;
    let ways: Way[] = [];
    for (const goal of stop.goals.keys()) {
      if ("closed" in stop && stop.closed && goal.building === stop.building) continue;
      const wish = this.wish(goal, resource, moving);
      if (wish < most) continue;
      if (wish > most) ways = [];
      most = wish;
      ways.push(wayTo(stop, goal));
    }
    if (!ways.length) return null;
    ways.sort((a, b) => a.metres - b.metres);
    const smooth = ways.filter((way) => !this.isAgainst(way, resource));
    const wanted = this.takeTurns(ways, resource);
    return { wanted, way: smooth.length ? this.takeTurns(smooth, resource) : wanted };
  }
  private takeTurns(ways: Way[], resource: Resource): Way {
    for (let i = 1; ways.length > 1; i++) {
      const turnOf = ({ stops }: Way) => this.useOf(stops[i - 1]!, stops[i]!, resource)?.turn ?? 0;
      const next = ways.reduce((a, b) => (turnOf(b) < turnOf(a) ? b : a)).stops[i];
      ways = ways.filter(({ stops }) => stops[i] === next);
    }
    return ways[0]!;
  }
  private useOf(from: Stop, to: Stop, resource: Resource) {
    return this.uses.get(from)?.get(to)?.[resource];
  }
  /** Whether the same thing wants to come the other way: swapping it for more of the same is no use. */
  private isAgainst({ stops }: Way, resource: Resource) {
    return stops.some((stop, i) => {
      const back = i ? this.useOf(stop, stops[i - 1]!, resource) : undefined;
      return back && this.time - back.at < MEMORY;
    });
  }
  /** Remembers whose turn it was. What was wanted counts as the last one, so that something else is next. */
  private note({ way, wanted }: Choice, resource: Resource) {
    for (const { stops } of [way, wanted]) {
      this.turns++;
      for (const [i, to] of stops.entries()) {
        if (!i) continue;
        const from = stops[i - 1]!;
        const uses = this.uses.get(from) ?? new Map<Stop, Partial<Record<Resource, Use>>>();
        this.uses.set(from, uses);
        uses.set(to, { ...uses.get(to), [resource]: { turn: this.turns, at: this.time } });
      }
    }
  }
  /** What is on its way there. */
  comingTo(building: Building) {
    return this.lumps.filter(({ goal }) => goal?.building === building).map(({ resource }) => resource);
  }
  private wish({ building }: Goal, resource: Resource, moving: boolean) {
    if (!building) return OPEN;
    const machine = building.machine!;
    if (!passes(machine.sieves?.in, resource)) return FULL;
    const wish = machine.wants(resource, this.comingTo(building));
    return wish === FULL && moving ? IF_NEEDED : wish;
  }
  private next(lump: Lump, stop: Stop) {
    if (!lump.goal || !stop.goals.has(lump.goal)) {
      const choice = this.choose(stop, lump.resource, true);
      lump.goal = choice?.way.goal ?? null;
      if (choice) this.note(choice, lump.resource);
    }
    return lump.goal ? stop.goals.get(lump.goal) : null;
  }

  /** How far something can go before it is too close to the lump in front of it. */
  private roomAhead(run: Run, s: number, direction: number, lump?: Lump) {
    let room = Infinity;
    for (const other of this.inside.get(run) ?? []) {
      const { trip, gone } = other;
      if (other === lump || gone || trip?.run !== run || directionOf(trip) !== direction) continue;
      const ahead = (trip.s - s) * direction;
      // of two in the same place, the one that has been going for longer is in front
      if (ahead < 0 || (ahead === 0 && lump && this.lumps.indexOf(other) > this.lumps.indexOf(lump))) continue;
      room = Math.min(room, ahead - GAP);
    }
    return room;
  }
  private enter(lump: Lump, step: Extract<Step, { run: Run }>) {
    lump.trip = { ...step, s: step.from };
    lump.held = 0;
    const others = this.inside.get(step.run) ?? [];
    if (!others.includes(lump)) this.inside.set(step.run, [...others, lump]);
  }
  /** Out of a machine, through the port that leads where it is going, once there is room there. */
  private leave(lump: Lump, hub: Hub) {
    const port = this.next(lump, hub)?.node as Node | undefined;
    const step = port?.goals.get(lump.goal!);
    if (!port || !step?.run) {
      lump.inside = undefined;
      const { at, out } = hub.ports[0]!;
      return this.spill(lump, at, out);
    }
    if (this.roomAhead(step.run, step.from, directionOf(step)) < 0) return;
    lump.inside = undefined;
    hub.leftAt = this.time;
    port.pulse = 1;
    this.enter(lump, step);
    lump.last = undefined;
    lump.born = 0;
    this.onPump(hub.building);
    playAt("pump", port.at);
  }
  private spill(lump: Lump, at: THREE.Vector3, out: THREE.Vector3) {
    lump.gone = true;
    for (let i = 0; i < 5; i++) {
      const velocity = out
        .clone()
        .multiplyScalar(2.5 + i * 0.9)
        .addScaledVector(vec().randomDirection(), 1.1);
      this.dust.puff(at, velocity, 0.55 + 0.2 * (i % 3), 0.8 + 0.1 * i, LIGHTS[lump.resource]);
    }
    playAt("spill", at);
  }

  update(dt: number) {
    this.time += dt;
    this.inside.clear();
    for (const lump of this.lumps) {
      const run = lump.trip?.run;
      if (!run) continue;
      const others = this.inside.get(run);
      if (others) others.push(lump);
      else this.inside.set(run, [lump]);
    }
    for (const hub of this.network.hubs.values()) this.pump(hub, dt);
    for (const lump of this.lumps) {
      if (lump.inside) {
        lump.inside.wait -= dt;
        if (lump.inside.wait <= 0 && this.time - lump.inside.hub.leftAt >= APART) this.leave(lump, lump.inside.hub);
      } else if (!lump.gone) this.travel(lump, dt);
    }
    this.lumps = this.lumps.filter((lump) => !lump.gone);
  }
  private pump(hub: Hub, dt: number) {
    const { source, building } = hub;
    hub.wait -= dt;
    if (hub.wait > 0 || this.time - hub.leftAt < APART) return;
    for (const resource of source.offers()) {
      if (!passes(building.machine?.sieves?.out, resource)) continue;
      const choice = this.choose(hub, resource, false);
      if (!choice) continue;
      const { goal, stops } = choice.way;
      const step = (stops[1] as Node).goals.get(goal);
      if (!step?.run) continue;
      const { live, line } = step.run;
      if (live.grown < line.length || this.roomAhead(step.run, step.from, directionOf(step)) < 0) return;
      hub.wait = Math.max(hub.wait, -0.05) + source.every;
      this.note(choice, resource);
      source.draw(resource);
      const lump: Lump = { resource, goal, born: 0, held: 0 };
      this.leave(lump, hub);
      this.lumps.push(lump);
      return;
    }
    hub.wait = EAGER;
  }
  private travel(lump: Lump, dt: number) {
    lump.born += dt;
    let left = SPEED * dt;
    while (left > 0 && lump.trip && !lump.gone) {
      const { trip } = lump;
      const { grown } = trip.run.live;
      const direction = directionOf(trip);
      if (grown < trip.to && direction > 0 && trip.s > grown - 1) return; // waits for a pipe that is still being laid
      const room = this.roomAhead(trip.run, trip.s, direction, lump);
      left = clamp(room, left * SLOW, left);
      const far = Math.abs(trip.to - trip.s);
      if (far > left) {
        trip.s += direction * left;
        return;
      }
      left -= far;
      const { node } = trip;
      const step = this.next(lump, node);
      if (step?.run && (step.run !== trip.run || directionOf(step) !== direction)) {
        trip.s = trip.to;
        lump.held += dt;
        if (lump.held < PATIENCE && this.roomAhead(step.run, step.from, directionOf(step), lump) < 0) return;
        if (step.run !== trip.run) lump.last = { run: trip.run, s: trip.to, direction };
      }
      node.pulse = Math.max(node.pulse, 0.9);
      if (step?.run) this.enter(lump, step);
      else if (step) {
        lump.trip = undefined;
        lump.inside = { hub: step.node as Hub, wait: THROUGH };
      } else if (node.building && node === lump.goal) {
        lump.gone = true;
        this.onArrive(node.building, lump.resource, node);
      } else this.spill(lump, node.at, node.out);
    }
  }

  /** Shows the lumps: each in its own pipe, and across the joint in the one before and after it. */
  show() {
    for (const run of this.network.runs) run.live.clear();
    for (const { trip, last, born, resource, goal } of this.lumps) {
      if (!trip) continue;
      const size = Math.min(1, born * 5);
      const colour = COLOURS[resource];
      const done = Math.abs(trip.s - trip.from);
      const left = Math.abs(trip.to - trip.s);
      trip.run.live.show(trip.s, size, colour);
      if (last && done < 2.2) last.run.live.show(last.s + last.direction * done, size, colour);
      const next = goal && trip.node.kind !== "tee" && left < 2.2 && trip.node.goals.get(goal);
      if (next && next.run && next.run !== trip.run)
        next.run.live.show(next.from - Math.sign(next.to - next.from) * left, size, colour);
    }
  }
}
