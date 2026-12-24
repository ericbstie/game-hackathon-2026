// What travels through the pipes.
import type * as THREE from "three";
import type { Building } from "../building/building";
import type { Dust } from "../effects";
import { FULL, TAKES, ASKS, IF_NEEDED } from "../machines/machine";
import { vec } from "../math";
import type { Stuff } from "../resources";
import { playAt } from "../sound";
import { along } from "./line";
import { type Goal, type Hub, type Network, type Node, type Run, SPILL, type Step } from "./network";

/** metres a second */
const SPEED = 6.5;
/** seconds between any two lumps that leave a machine, and how long one takes to get through it */
const APART = 0.38;
const THROUGH = 0.45;
/** how long a machine that just got somewhere to send things waits at most */
const EAGER = 0.35;

type Trip = Extract<Step, { run: Run }> & { s: number };
interface Lump {
  stuff: Stuff;
  goal: Goal | null;
  /** seconds since it left a machine */
  born: number;
  trip?: Trip;
  /** or it is inside a machine, for this many more seconds */
  inside?: { hub: Hub; wait: number };
  /** the pipe before this one, where its tail still shows */
  last?: { run: Run; s: number; direction: number };
  gone?: boolean;
}
const directionOf = ({ from, to }: Trip) => Math.sign(to - from);

export class Traffic {
  private lumps: Lump[] = [];
  /** when something was last sent to a place, so they take turns */
  private readonly served = new Map<Goal, number>();
  private time = 0;

  constructor(
    private readonly network: Network,
    private readonly dust: Dust,
    /** Something got where it is used. */
    private readonly onArrive: (building: Building, stuff: Stuff, node: Node) => void,
    /** A machine pushed something out. */
    private readonly onPump: (building: Building) => void,
  ) {}

  /** After pipes changed: everything on its way looks again at the first stop it comes to. */
  reconsider() {
    for (const lump of this.lumps) {
      lump.goal = null;
      const { trip } = lump;
      if (!trip) continue;
      const direction = directionOf(trip);
      const next = trip.run.stops
        .filter(({ s }) => (s - trip.s) * direction > 1e-3)
        .sort((a, b) => (a.s - b.s) * direction)[0];
      if (next) Object.assign(trip, { to: next.s, node: next.node });
    }
  }
  /** Lets everything in a pipe spill out of it. */
  empty(run: Run) {
    for (const lump of this.lumps) {
      if (lump.trip?.run !== run) continue;
      const { at, up } = along(run.line, lump.trip.s);
      this.spill(lump, at, up);
    }
  }
  forget(hub: Hub) {
    this.lumps = this.lumps.filter((lump) => lump.inside?.hub !== hub);
  }

  /**
   * Where something goes from here: to whoever asks for it, or else to everything that takes it in turn, or else out of the
   * nearest open end. Something that is `moving` has to go somewhere, even when that is full.
   */
  private choose(stop: Node | Hub, moving: boolean) {
    let best: Goal | null = null;
    let most = -1;
    let since = 0;
    for (const goal of stop.goals.keys()) {
      if ("closed" in stop && stop.closed && goal === stop.building) continue;
      const wish = this.wish(goal, moving);
      const servedAt = this.served.get(goal) ?? -1;
      if (wish < 0 || wish < most || (wish === most && servedAt >= since)) continue;
      most = wish;
      best = goal;
      since = servedAt;
    }
    return best;
  }
  private wish(goal: Goal, moving: boolean) {
    if (goal === SPILL) return (IF_NEEDED + TAKES) / 2;
    const coming = this.lumps.filter((lump) => lump.goal === goal).length;
    const wish = goal.machine!.wants(coming);
    if (wish === ASKS && coming) return IF_NEEDED;
    return wish === FULL && moving ? IF_NEEDED : wish;
  }
  private next(lump: Lump, stop: Node | Hub) {
    if (!lump.goal || !stop.goals.has(lump.goal)) {
      lump.goal = this.choose(stop, true);
      if (lump.goal && lump.goal !== SPILL) this.served.set(lump.goal, this.time);
    }
    return lump.goal ? stop.goals.get(lump.goal) : null;
  }
  /** Out of a machine, through the port that leads where it is going. */
  private leave(lump: Lump, hub: Hub) {
    const port = this.next(lump, hub)?.node as Node | undefined;
    const step = port?.goals.get(lump.goal!);
    lump.inside = undefined;
    if (!port || !step?.run) {
      const { at, out } = hub.ports[0]!;
      return this.spill(lump, at, out);
    }
    hub.leftAt = this.time;
    port.pulse = 1;
    lump.trip = { ...step, s: step.from };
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
      this.dust.puff(at, velocity, 0.55 + 0.2 * (i % 3), 0.8 + 0.1 * i, lump.stuff.colour);
    }
    playAt("spill", at);
  }

  update(dt: number) {
    this.time += dt;
    for (const hub of this.network.hubs.values()) this.send(hub, dt);
    for (const lump of this.lumps) {
      if (lump.inside) {
        lump.inside.wait -= dt;
        if (lump.inside.wait <= 0 && this.time - lump.inside.hub.leftAt >= APART) this.leave(lump, lump.inside.hub);
      } else if (!lump.gone) this.travel(lump, dt);
    }
    this.lumps = this.lumps.filter((lump) => !lump.gone);
  }
  private send(hub: Hub, dt: number) {
    const goal = this.choose(hub, false);
    const step = goal && (hub.goals.get(goal)!.node as Node).goals.get(goal);
    if (!step?.run) {
      hub.wait = Math.min(hub.wait, EAGER);
      return;
    }
    if (step.run.live.grown < step.run.line.length) return;
    hub.wait -= dt;
    if (hub.wait > 0 || this.time - hub.leftAt < APART || !hub.source.ready) return;
    hub.wait = Math.max(hub.wait, -0.05) + hub.source.every;
    if (goal !== SPILL) this.served.set(goal!, this.time);
    const lump: Lump = { stuff: hub.source.draw(), goal, born: 0 };
    this.leave(lump, hub);
    this.lumps.push(lump);
  }
  private travel(lump: Lump, dt: number) {
    lump.born += dt;
    let left = SPEED * dt;
    while (left > 0 && lump.trip && !lump.gone) {
      const { trip } = lump;
      const { grown } = trip.run.live;
      const direction = directionOf(trip);
      if (grown < trip.to && direction > 0 && trip.s > grown - 1) return; // waits for a pipe that is still being laid
      const far = Math.abs(trip.to - trip.s);
      if (far > left) {
        trip.s += direction * left;
        return;
      }
      left -= far;
      const { node } = trip;
      node.pulse = Math.max(node.pulse, 0.9);
      const step = this.next(lump, node);
      if (step?.run) {
        if (step.run !== trip.run) lump.last = { run: trip.run, s: trip.to, direction };
        lump.trip = { ...step, s: step.from };
      } else if (step) {
        lump.trip = undefined;
        lump.inside = { hub: step.node as Hub, wait: THROUGH };
      } else if (node.role === "in") {
        lump.gone = true;
        this.onArrive(node.building!, lump.stuff, node);
      } else this.spill(lump, node.at, node.out);
    }
  }

  /** Shows the lumps: each in its own pipe, and across the joint in the one before and after it. */
  show() {
    for (const run of this.network.runs) run.live.clear();
    for (const { trip, last, born, stuff, goal } of this.lumps) {
      if (!trip) continue;
      const size = Math.min(1, born * 5);
      const done = Math.abs(trip.s - trip.from);
      const left = Math.abs(trip.to - trip.s);
      trip.run.live.show(trip.s, size, stuff.colour);
      if (last && done < 2.2) last.run.live.show(last.s + last.direction * done, size, stuff.colour);
      const next = goal && trip.node.kind !== "tee" && left < 2.2 && trip.node.goals.get(goal);
      if (next && next.run && next.run !== trip.run)
        next.run.live.show(next.from - Math.sign(next.to - next.from) * left, size, stuff.colour);
    }
  }
}
