// The pipe tool: what you point at, the pipe you are about to lay, and the click that lays it.
import * as THREE from "three";
import { FITS, hologram, hologramMesh, REFUSED, SNAPPED } from "../look/hologram";
import { clamp, ease, lerp, vec } from "../math";
import { play } from "../sound";
import type { Building } from "../building/building";
import type { Role } from "../building/structures";
import { isTank } from "../machines/machine";
import { sum } from "../resources";
import type { Planet } from "../world/planet";
import { along, type Line, lineThrough } from "./line";
import { isFree, isNode, type Joint, joins, type Network, type Node, type Run } from "./network";
import type { Pipes } from "./pipes";
import { Rings } from "./rings";
import { type Problem, PROBLEMS, findWay, type Way } from "./route";
import { buffers, CLEAR, Shape } from "./shape";

/** how far apart the ends of a pipe may be in the open, in metres */
const REACH = 34;
/** how close by and how far off the end can be put on the ground */
const NEAR = 2.5;
const FAR = 22;
/** what is this much higher than the place you aim at hangs over it, in metres */
const OVERHANG = 2;
/** seconds until it looks for the best rings between two machines again */
const AGAIN = 0.5;
/** how much further beside a machine that stands out you can aim */
const EASIER = 1.4;
/** how much each click of the scroll wheel turns the end */
export const TURN = Math.PI / 12;

type Start = Joint & { out: THREE.Vector3 };
const isSame = (a: Joint | null, b: Joint | null) =>
  a === b || (!!a?.on && a.on.run === b?.on?.run && a.on.s === b.on.s);
/** The machine it belongs to, and which side of it when things go in and come out. */
function nameOf(joint: Joint, withSide = false) {
  const { building, role } = isNode(joint) ? joint : {};
  if (!building) return "";
  const hasSides = withSide && new Set(building.structure.ports.map((port) => port.role)).size > 1;
  const side = !hasSides ? "" : role === "in" ? "the way into " : role === "out" ? "the way out of " : "";
  return `${side}the ${building.structure.name.toLowerCase()}`;
}

export class PipeTool {
  hint = "";
  state: "" | "ok" | "no" = "";
  /** the machines whose rings stand out and are easier to point at, or none to treat them all the same */
  lead: Building[] = [];
  private start: Start | null = null;
  /** where the pipe leaves, which can be another ring of the same machine when that is the only one with a way to the end */
  private begin: Start | null = null;
  /** the best rings between two machines, for as long as you aim at the same one */
  private best: { start: Joint; hit: Joint; since: number; pair: { start: Start; end: Node; way: Way } | null } | null =
    null;
  /** what a click would join, and the way there */
  private end: Joint | null = null;
  private way: Way | null = null;
  /** what is pointed at, also when a pipe can't go there */
  private goal: Joint | null = null;
  private turns = 0;
  /** the direction from the middle of the planet to an end in the open, which trails the aim a little */
  private soft: THREE.Vector3 | null = null;
  /** how far from the middle that end is at most: what is higher hangs over it */
  private below = Infinity;
  private jolt = 0;
  private time = 0;
  private readonly material = hologram();
  private readonly ghost = hologramMesh(new THREE.BufferGeometry(), this.material);
  private readonly ghostData = buffers();
  private readonly rings: Rings;

  constructor(
    scene: THREE.Scene,
    private readonly pipes: Pipes,
    /** The ground that is pointed at, between so near and so far. */
    private readonly footing: (ray: THREE.Ray, near: number, far: number) => THREE.Vector3 | null,
  ) {
    this.rings = new Rings(scene);
    this.ghost.traverse((o) => (o.frustumCulled = false));
    this.ghost.visible = false;
    scene.add(this.ghost);
  }

  /** Every frame while the tool is out. */
  aim(ray: THREE.Ray, dt: number, planetHere: Planet) {
    const before = this.goal;
    this.end = this.way = null;
    this.state = "";
    this.ghost.visible = false;
    const { start } = this;
    const planet = start?.planet ?? planetHere;
    let hit: Joint | null = this.pick(ray, start) ?? this.ofMachine(ray, start)[0] ?? null;
    if (hit?.planet !== planet) hit = null;
    if (hit && !isSame(hit, before)) {
      play("valid");
      if (start) this.jolt = 1;
    }
    if (!start) {
      this.goal = this.end = hit;
      this.state = hit ? "ok" : "";
      if (!hit) this.say("Click on a machine to start there");
      else if (hit.on) {
        branch(hit, ray.origin);
        this.say("Click to branch off here");
      } else this.say(`Click to start ${nameOf(hit) ? `at ${nameOf(hit, true)}` : "here"}`);
      if (hit) this.preview(hit as Start);
      return;
    }

    let isStretched = false;
    let end = hit;
    if (hit) this.soft = planet.upAt(hit.at);
    else {
      const at = this.footing(ray, NEAR, FAR);
      if (!at) {
        this.goal = null;
        return this.say("Aim at the ground");
      }
      // it stretches as far as it can towards where you look
      const from = planet.upAt(start.at);
      const to = planet.upAt(at);
      const most = REACH / planet.radius;
      isStretched = from.angleTo(to) > most;
      if (isStretched) to.copy(from).applyAxisAngle(vec().crossVectors(from, planet.upAt(at)).normalize(), most);
      this.soft = this.soft ? this.soft.lerp(to, ease(24, dt)).normalize() : to;
      this.below = at.distanceTo(planet.centre) + OVERHANG;
      end = this.openEnd(planet);
    }
    if (start.at.distanceTo(end!.at) < 2) {
      this.goal = null;
      return this.say("Now point where it should go");
    }
    if (end!.on) branch(end!, start.at);
    if (start.on) branch(start, end!.at);
    const { network } = this.pipes;
    let way = findWay(start, end!, planet, network);
    if (areOutputs(start, end!)) way.problem = "outputs";
    let begin = start;
    const other = (way.problem || areInputs(start, end!)) && hit && !hit.on && this.between(ray, start, hit);
    if (other) {
      begin = other.start;
      hit = end = other.end;
      way = other.way;
    }
    for (let i = 0; !hit && i < 5 && way.problem === "far"; i++) {
      this.below = lerp(this.below, start.at.distanceTo(planet.centre) + OVERHANG, 0.12);
      this.soft!.lerp(planet.upAt(start.at), 0.12).normalize();
      end = this.openEnd(planet);
      isStretched = true;
      way = findWay(start, end, planet, network);
    }
    this.goal = end;
    this.begin = begin;
    this.way = way;
    this.end = way.problem ? null : end;
    this.state = way.problem ? "no" : "ok";
    this.say(
      way.problem
        ? PROBLEMS[way.problem]
        : hit
          ? hit.on
            ? "Click to join this pipe"
            : `Click to connect${nameOf(hit) && ` it to ${nameOf(hit, true)}`}`
          : isStretched
            ? "As long as one piece goes. Click, then keep going"
            : "Aim at another machine, or click to lay it here",
    );
    this.showWay(way.line, begin, end!, way.problem, !!hit);
  }
  private say(words: string) {
    this.hint = `<b>Pipe</b>${words}`;
  }

  /** Whether you rather mean another one now: of a machine that stands out, or a way in for what comes out of a machine. */
  private isAside({ building, role }: Node) {
    const { start, lead } = this;
    if (start && isNode(start) && start.hub && role === "out") return true;
    return !!lead.length && !!building && !lead.includes(building);
  }
  /** What is pointed at: a free port or an open end first, then the side of a pipe. */
  private pick(ray: THREE.Ray, from: Joint | null): Joint | null {
    const away = vec();
    let best: Joint | null = null;
    let score = 1;
    const building = ownerOf(from);
    // what is behind the machine that you point at doesn't count
    const front = this.machineAt(ray);
    const far = front?.isHit ? front.ahead + front.building.structure.girth * front.building.structure.scale : Infinity;
    for (const node of this.pipes.network.nodes) {
      if (node.kind === "tee" || !isFree(node) || node === from || (building && node.building === building)) continue;
      const ahead = away.subVectors(node.at, ray.origin).dot(ray.direction);
      if (ahead < 0 || away.length() > 46 || (ahead > far && node.building !== front?.building)) continue;
      const near = ray.distanceToPoint(node.at) / (1.15 + ahead * 0.055) + (node.out.dot(away) > 0 ? 0.3 : 0);
      const isEarly =
        !from && node.role === "out" && node.building && isUnused(node.building, this.ringsOf(node.building));
      const off = near * (this.isAside(node) ? 1.6 : 1) * (isEarly ? 2.5 : 1);
      if (off >= score) continue;
      score = off;
      best = node;
    }
    if (best) return best;
    score = 1;
    for (const run of this.pipes.network.runs) {
      const { line, size, planet, joints } = run;
      if (
        line.length < 3 ||
        (from && isNode(from) && joins(from, run) && line.length < 12) ||
        ray.distanceToPoint(run.middle) > run.reach + 3
      )
        continue;
      // it clicks along from one white stretch to the next
      for (let k = 0; k < joints; k++) {
        const s = (k + 0.5) * size;
        if (run.stops.some((stop) => Math.abs(stop.s - s) < 2)) continue;
        const { at, way, up } = along(line, s);
        const ahead = away.subVectors(at, ray.origin).dot(ray.direction);
        if (ahead < 0 || ahead > Math.min(34, far)) continue;
        const off = distanceToStretch(ray, at, way.clone().multiplyScalar(size / 2)) / (0.85 + ahead * 0.02);
        if (off >= score) continue;
        score = off;
        best = { kind: "tee", on: { run, s, way }, at, up, planet };
      }
    }
    return best;
  }
  private ringsOf(building: Building) {
    return [...this.pipes.network.nodes].filter((node) => node.building === building && node.kind === "port");
  }
  private ringsOfOwner(joint: Joint) {
    const building = ownerOf(joint);
    return building ? this.ringsOf(building) : [];
  }
  /** The machine that is pointed at, and how far off it is. `isHit` when it isn't just beside where you point. */
  private machineAt(ray: THREE.Ray) {
    let best: { building: Building; ahead: number; isHit: boolean } | undefined;
    const middle = vec();
    for (const building of new Set([...this.pipes.network.nodes].map((node) => node.building))) {
      if (!building) continue;
      const { place, structure } = building;
      const { heights, girth, scale } = structure;
      for (const height of heights) {
        middle.copy(place.position).addScaledVector(place.up, height * scale);
        const off = ray.distanceToPoint(middle) / (girth * scale);
        const ahead = middle.sub(ray.origin).dot(ray.direction);
        if (ahead < 0 || ahead > 34 || off > (this.lead.includes(building) ? EASIER : 1)) continue;
        const isHit = off <= 1;
        // one that you really point at goes before one that you nearly do
        if (best && (best.isHit === isHit ? best.ahead < ahead : best.isHit)) continue;
        best = { building, ahead, isHit };
      }
    }
    return best;
  }
  /** The free rings of the machine that is pointed at, the best one first. */
  private ofMachine(ray: THREE.Ray, from: Joint | null) {
    const building = this.machineAt(ray)?.building;
    const its = building ? this.ringsOf(building) : [];
    const isIn = from ? roleOf(from) === "in" : its.some(({ role }) => role !== "in") && !isUnused(building!, its);
    const goesOut = !!from && this.ringsOfOwner(from).some(({ role }) => role === "out");
    const goes = (role: Node["role"]) => (isIn ? role !== "in" || goesOut : role !== "out");
    const at = from?.at ?? ray.origin;
    return its
      .filter((node) => isFree(node) && goes(node.role))
      .filter((node) => !from || (node.building !== ownerOf(from) && (!!looseOf(from) || !areOutputs(from, node))))
      .sort((a, b) => a.at.distanceTo(at) - b.at.distanceTo(at));
  }
  /** The shortest pipe from any ring of the machine that it starts at to any ring of the one that is pointed at. Aiming at a
   * machine is enough. It takes the place of a loose piece that can't get there. */
  private between(ray: THREE.Ray, start: Start, hit: Joint) {
    const { best, time } = this;
    if (best?.start === start && best.hit === hit && time - best.since < AGAIN) return best.pair;
    const { network } = this.pipes;
    const building = ownerOf(start);
    const loose = looseOf(start);
    const starts = building ? this.ringsOf(building).filter((ring) => isFree(ring) || ring === loose?.port) : [start];
    const others = loose
      ? { ...network, runs: new Set([...network.runs].filter((run) => run !== loose.run)) }
      : network;
    const pairs = starts.flatMap((from) =>
      this.ofMachine(ray, from).map((end) => ({
        start: from,
        end,
        way: findWay(from, end, start.planet, others as Network),
      })),
    );
    const [pair = null] = pairs
      .filter(({ start, end, way }) => !way.problem && !areOutputs(start, end) && !areInputs(start, end))
      .sort((a, b) => a.way.line.length - b.way.line.length);
    this.best = { start, hit, since: time, pair };
    return pair;
  }
  /** An open end on the ground, where `soft` points. */
  private openEnd(planet: Planet): Joint {
    const up = this.soft!.clone();
    return { kind: "end", planet, up, at: planet.surface(up, CLEAR, this.below), turn: this.turns * TURN };
  }

  // ---------- the hologram ----------
  private showWay(line: Line, start: Start, end: Joint, problem: Problem | undefined, isSnapped: boolean) {
    const origin = line.frames[0]!.at;
    const shape = new Shape(origin, this.ghostData);
    const { joints, size } = shape.tube(line, { coarse: 1.6 });
    for (let j = 1; j < joints; j++) {
      const place = along(line, j * size);
      shape.add("joint1", place, { level: 1 });
      if (j % 2 === 0) this.pipes.addFoot(shape, place, start.planet, { level: 1 });
    }
    addTip(shape, start);
    if (end.kind === "end" && !isNode(end)) {
      const mouth = along(line, line.length);
      for (const name of ["rim", "sleeve", "throat"] as const) shape.add(name, mouth, { level: 1 });
      this.pipes.addFoot(shape, mouth, end.planet, { level: 1, always: true });
    } else addTip(shape, end);
    this.show(shape, origin, problem ? REFUSED : isSnapped ? SNAPPED : FITS);
  }
  /** Before the first click: a short piece of pipe that shows where it will leave. */
  private preview(start: Start) {
    const tip = start.at.clone().addScaledVector(start.out, 1.5);
    const line = lineThrough([start.at.clone(), tip], (point) => start.planet.upAt(point));
    const shape = new Shape(start.at, this.ghostData);
    shape.tube(line, { coarse: 1.6 });
    shape.add("joint1", line.frames[line.last]!, { level: 1 });
    addTip(shape, start);
    this.show(shape, start.at, SNAPPED);
  }
  private show(shape: Shape, origin: THREE.Vector3, colour: string) {
    shape.into(this.ghost.geometry);
    this.ghost.position.copy(origin);
    this.ghost.visible = true;
    this.jolt *= 0.86;
    const { color, strength, time } = this.material.uniforms;
    color!.value.set(colour);
    strength!.value = colour === REFUSED ? 1.9 : 1.15 + 0.15 * Math.sin(this.time * 5) + this.jolt;
    time!.value = this.time;
  }

  // ---------- clicks ----------
  get isLaying() {
    return !!this.start;
  }
  /** the machine that the pipe you are laying starts at */
  /** Whether what this machine gives runs into the pipe in hand. */
  comesFrom(building: Building) {
    const { start } = this;
    if (!start) return false;
    const goals = this.pipes.network.hubs.get(building)?.goals;
    const nodes = isNode(start) ? [start] : [start.on!.run.a, start.on!.run.b];
    return nodes.some((node) => (node.building === building && node.role !== "in") || goals?.has(node));
  }
  /** Returns whether it did anything. */
  click() {
    const { start, begin, end, way } = this;
    if (!end) {
      play("deny");
      return false;
    }
    this.turns = 0;
    this.soft = null;
    if (!start) {
      this.start = end as Start;
      if (isNode(end)) end.pulse = 1;
      play("join");
      return true;
    }
    const loose = looseOf(start);
    if (begin !== start && loose) this.pipes.remove(loose.run);
    const laid = this.pipes.lay(begin!, end, way!.line);
    // from an open end you carry on with the next piece
    this.start = isNode(end) || end.on ? null : laid;
    this.goal = null;
    this.ghost.visible = false;
    return true;
  }
  /** Lets go of the pipe in hand. Returns false when there was none. */
  cancel() {
    if (!this.start) return false;
    this.stop();
    play("close");
    return true;
  }
  stop() {
    this.start = this.begin = this.end = this.way = this.goal = this.soft = this.best = null;
    this.ghost.visible = false;
  }
  /** Lets go of the pipe in hand when what it starts from is gone. */
  forget() {
    const { start } = this;
    const { nodes, runs } = this.pipes.network;
    if (start && !(isNode(start) ? nodes.has(start) : runs.has(start.on!.run))) this.stop();
  }
  scroll(steps: number) {
    this.turns += steps;
  }

  update(dt: number, eye: THREE.Vector3, isOut: boolean) {
    this.time += dt;
    const { start, goal } = this;
    const building = start && isNode(start) ? start.building : undefined;
    this.rings.update(dt, this.pipes.network.nodes, eye, (node: Node) => {
      if (!isOut || node.kind === "tee" || !isFree(node)) return 0;
      if (node === goal || node === start) return 1.5;
      if (building && node.building === building) return 0;
      // out of one and into the other
      if (start && isNode(start) && start.role && start.role !== "through" && node.role === start.role) return 0;
      return this.isAside(node) ? 0.3 : 1;
    });
  }
}

/** The piece of pipe that ends here and only goes to a machine, and where it joins that. */
function looseOf(joint: Joint | null) {
  if (!joint || !isNode(joint) || joint.kind !== "end" || joint.links.length !== 1) return;
  const [run] = joint.links as [Run];
  const port = run.a === joint ? run.b : run.a;
  return run.stops.length === 2 && port.building ? { run, port } : undefined;
}
const ownerOf = (joint: Joint | null) =>
  joint && isNode(joint) ? (joint.building ?? looseOf(joint)?.port.building) : undefined;
/** Of a ring, or of the only kind of rings that a loose pipe is joined to. */
function roleOf(joint: Joint | null): Role | undefined {
  if (!joint) return;
  if (isNode(joint) && joint.role) return joint.role;
  const runs = new Set(isNode(joint) ? joint.links : [joint.on?.run ?? []].flat());
  const roles = new Set<Role>();
  for (const run of runs)
    for (const { node } of run.stops) {
      if (node.role) roles.add(node.role);
      for (const link of node.links) runs.add(link);
    }
  return roles.size === 1 ? [...roles][0] : undefined;
}
/** Whether it is a mixer or the like that nothing has gone into yet. */
function isUnused({ machine, structure }: Building, nodes: Node[]) {
  const ins = nodes.filter((node) => node.role === "in");
  return (
    isTank(machine) &&
    ins.length > 0 &&
    structure.ports.length > ins.length &&
    !sum(machine.counts) &&
    ins.every((node) => !node.links.length)
  );
}
/** Whether nothing can go from one to the other: a drill passes on what other drills dig, but takes in nothing else. */
const areOutputs = (a: Joint, b: Joint) => {
  const roles = [roleOf(a), roleOf(b)];
  return roles.includes("out") && !roles.includes("in") && !roles.includes(undefined);
};
const areInputs = (a: Joint, b: Joint) => roleOf(a) === "in" && roleOf(b) === "in";
/** Picks the side of a pipe that a branch leaves from. */
function branch(tee: Joint, toward: THREE.Vector3) {
  const side = vec().crossVectors(tee.up, tee.on!.way).normalize();
  tee.out = vec().subVectors(toward, tee.at).dot(side) < 0 ? side.negate() : side;
}
/** The ball where a branch leaves. */
function addTip(shape: Shape, { on, at, up }: Joint) {
  if (on) shape.add("ball", { at, way: on.way, up }, { level: 1 });
}
/** How far a ray passes from a straight stretch around `middle`, that goes `half` to either side. */
function distanceToStretch(ray: THREE.Ray, middle: THREE.Vector3, half: THREE.Vector3) {
  const to = vec().subVectors(ray.origin, middle);
  const across = half.dot(ray.direction);
  const straight = half.lengthSq() - across * across;
  const x = straight > 1e-6 ? clamp((half.dot(to) - across * ray.direction.dot(to)) / straight, -1, 1) : 0;
  return ray.distanceToPoint(middle.clone().addScaledVector(half, x));
}
