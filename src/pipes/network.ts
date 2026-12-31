// Which pipe is joined to what, and the way through all of it to wherever something is wanted.
import type * as THREE from "three";
import type { Building } from "../building/building";
import type { Role } from "../building/structures";
import type { Source } from "../machines/machine";
import type { Planet, Solid } from "../world/planet";
import type { Line } from "./line";
import type { LivePipe } from "./paint";

/** Somewhere a pipe starts or ends: a port of a building, an open end, or the side of another pipe. */
export interface Joint {
  kind: "port" | "end" | "tee";
  planet: Planet;
  at: THREE.Vector3;
  up: THREE.Vector3;
  /** the way a pipe leaves it; an open end that isn't laid yet takes any */
  out?: THREE.Vector3;
  /** how far the player turned such an end, in radians */
  turn?: number;
  /** the pipe that a tee sits on, how far along it, and the way that pipe goes there */
  on?: { run: Run; s: number; way: THREE.Vector3 };
}
/** A joint that is really there. */
export interface Node extends Joint {
  out: THREE.Vector3;
  links: Run[];
  goals: Goals;
  role?: Role;
  building?: Building;
  hub?: Hub;
  mesh?: THREE.Mesh;
  /** goes to 1 when something happens here, and fades */
  pulse: number;
}
/** Inside a machine, where its ports meet. */
export interface Hub {
  building: Building;
  ports: Node[];
  /** only sends out what it made itself; the others also pass things on */
  closed: boolean;
  goals: Goals;
  source: Source;
  /** when the last lump left, and how long until it makes the next */
  leftAt: number;
  wait: number;
}
export interface Run {
  a: Node;
  b: Node;
  line: Line;
  planet: Planet;
  live: LivePipe;
  /** how many pieces of white tube it has, and how long each is */
  joints: number;
  size: number;
  middle: THREE.Vector3;
  reach: number;
  /** everything joined to it, in order */
  stops: { node: Node; s: number }[];
  solids: Solid[];
}

/** Where something can go: an entry of a machine, or an open end that it runs out of. */
export type Goal = Node;
/** Along a pipe to the next node, or into or out of a machine. */
export type Step = { run: Run; from: number; to: number; node: Node } | { run?: undefined; node: Node | Hub };
/** From here, the next step towards every place that something can go; null when this is it. */
type Goals = Map<Goal, Step | null>;
/** All of the stops on the way to a place, from where it starts. */
export interface Way {
  goal: Goal;
  stops: (Node | Hub)[];
  metres: number;
}

/** metres it counts as to go through a machine */
const INSIDE = 1.5;

export const isNode = (joint: Joint): joint is Node => "links" in joint;
/** Whether another pipe can be joined to it. */
export const isFree = (node: Node) => node.links.length < (node.kind === "port" ? 1 : 2);
/** The way to something that can be reached from here. */
export function wayTo(from: Node | Hub, goal: Goal): Way {
  const stops = [from];
  let metres = 0;
  for (let step = from.goals.get(goal); step; step = step.node.goals.get(goal)) {
    stops.push(step.node);
    metres += step.run ? Math.abs(step.to - step.from) : INSIDE;
  }
  return { goal, stops, metres };
}
/** Whether a pipe touches it. */
export const joins = (joint: Joint, run: Run) => joint.on?.run === run || (isNode(joint) && joint.links.includes(run));

export class Network {
  readonly nodes = new Set<Node>();
  readonly runs = new Set<Run>();
  readonly hubs = new Map<Building, Hub>();

  /** Finds the shortest way from everywhere to every entry that takes resources, and to every open end. */
  reroute() {
    for (const stop of [...this.nodes, ...this.hubs.values()]) stop.goals = new Map();
    for (const node of this.nodes)
      if (node.links.length === 1 && (node.role === "in" || node.kind === "end")) this.spread(node);
  }
  private spread(goal: Goal) {
    const far = new Map<Node | Hub, number>();
    const todo: (Node | Hub)[] = [];
    const reach = (stop: Node | Hub, metres: number, step: Step | null) => {
      if (metres >= (far.get(stop) ?? Infinity)) return;
      far.set(stop, metres);
      stop.goals.set(goal, step);
      if (!todo.includes(stop)) todo.push(stop);
    };
    reach(goal, 0, null);
    while (todo.length) {
      todo.sort((a, b) => far.get(a)! - far.get(b)!);
      const stop = todo.shift()!;
      const metres = far.get(stop)!;
      if ("ports" in stop) {
        if (!stop.closed) for (const port of stop.ports) reach(port, metres + INSIDE, { node: stop });
        continue;
      }
      if (stop.hub) reach(stop.hub, metres + INSIDE, { node: stop });
      for (const run of stop.links) {
        const i = run.stops.findIndex(({ node }) => node === stop);
        const to = run.stops[i]!.s;
        for (const next of [run.stops[i - 1], run.stops[i + 1]])
          if (next) reach(next.node, metres + Math.abs(next.s - to), { run, from: next.s, to, node: stop });
      }
    }
  }
}
