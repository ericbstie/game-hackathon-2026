// The pipes that have been laid.
import * as THREE from "three";
import type { Building } from "../building/building";
import type { Dust } from "../effects";
import type { Source } from "../machines/machine";
import { ease, flatten, vec } from "../math";
import type { Resource } from "../resources";
import { play } from "../sound";
import type { Planet, Solid } from "../world/planet";
import { along, type Frame, type Line } from "./line";
import { isNode, type Joint, Network, type Node, type Run, SPILL } from "./network";
import { GROWN, LivePipe, stillMesh } from "./paint";
import { CLEAR, RADIUS, Shape } from "./shape";
import { Traffic } from "./traffic";

/** What you bump into: a round pipe on a narrow foot, from the ground up. */
const BODY = Array.from({ length: 10 }, (_, k) => {
  const high = ((k + 0.5) / 10) * (CLEAR + RADIUS) - CLEAR;
  const width = RADIUS * RADIUS - high * high;
  return width > 0 ? Math.max(Math.sqrt(width), high > 0 ? 0.44 : 0) : 0;
});

/** A pipe that is still being laid: how much is there, and what still has to happen on the way. */
interface Growth {
  run: Run;
  metres: number;
  rings: number;
  feet: { at: THREE.Vector3; d: number }[];
}

export class Pipes {
  readonly network = new Network();
  private readonly traffic: Traffic;
  private growing: Growth[] = [];
  private shrinking: Run[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly dust: Dust,
    onArrive: (building: Building, resource: Resource, input: number) => void,
    onPump: (building: Building) => void,
  ) {
    const inputOf = (building: Building, node: Node) =>
      this.portsOf(building)
        .filter(({ role }) => role === "in")
        .indexOf(node);
    this.traffic = new Traffic(
      this.network,
      dust,
      (building, resource, node) => onArrive(building, resource, inputOf(building, node)),
      onPump,
    );
  }

  private portsOf = (building: Building) => [...this.network.nodes].filter((node) => node.building === building);
  private changed() {
    this.network.reroute();
    this.traffic.reconsider();
  }

  /** After a filter changed. */
  reconsider() {
    this.traffic.reconsider();
  }

  // ---------- buildings ----------
  /** What is on its way to it. */
  comingTo(building: Building) {
    return this.traffic.comingTo(building);
  }
  /** Makes the ports of a building work. `source` is what makes the resources that it sends out. */
  connect(building: Building, source?: Source) {
    const { model, structure, place } = building;
    const { planet } = place;
    if (!planet) return;
    model.updateMatrixWorld(true);
    const ports = structure.ports.map(({ at, out, role }): Node => ({
      kind: "port",
      role,
      building,
      planet,
      at: model.localToWorld(vec(...at)),
      out: vec(...out)
        .applyQuaternion(model.quaternion)
        .normalize(),
      up: place.up,
      links: [],
      goals: new Map(),
      pulse: 0,
    }));
    for (const port of ports) this.network.nodes.add(port);
    if (source) {
      const outputs = ports.filter(({ role }) => role !== "in");
      const hub = {
        building,
        ports: outputs,
        closed: outputs[0]!.role === "out",
        goals: new Map(),
        source,
        leftAt: -9,
        wait: 0.5,
      };
      for (const port of outputs) port.hub = hub;
      this.network.hubs.set(building, hub);
    }
    this.changed();
  }
  /** Joins everything that was joined to `old` to a building that takes its place, with the same ports. */
  pass(old: Building, building: Building, source?: Source) {
    const { hubs } = this.network;
    for (const node of this.portsOf(old)) node.building = building;
    const hub = hubs.get(old);
    hubs.delete(old);
    if (hub && source) hubs.set(building, Object.assign(hub, { building, source }));
    this.changed();
  }
  /** Leaves the pipes of a building that is removed with open ends. */
  disconnect(building: Building) {
    const { nodes, hubs } = this.network;
    for (const node of this.portsOf(building)) {
      if (!node.links.length) {
        nodes.delete(node);
        continue;
      }
      node.kind = "end";
      node.role = node.building = node.hub = undefined;
      this.dress(node);
    }
    const hub = hubs.get(building);
    if (hub) this.traffic.forget(hub);
    hubs.delete(building);
    this.changed();
  }

  // ---------- laying ----------
  /** Lays a pipe along a line, and returns its far end. */
  lay(from: Joint, to: Joint, line: Line) {
    const { scene, network } = this;
    const { planet } = from;
    const origin = line.frames[0]!.at.clone();
    const shape = new Shape(origin);
    const { joints, size } = shape.tube(line, { seed: network.runs.size * 3 });
    const feet: Growth["feet"] = [];
    for (let j = 1; j < joints; j++) {
      const place = along(line, j * size);
      shape.add(`joint${((j + network.runs.size) % 4) as 0 | 1 | 2 | 3}`, place, { d: j * size });
      const at = j % 2 ? null : this.addFoot(shape, place, planet, { d: j * size });
      if (at) feet.push({ at, d: j * size });
    }
    const a = this.settle(from, line, false);
    const b = this.settle(to, line, true);
    const live = new LivePipe(shape.keep());
    live.grown = 0;
    live.mesh.position.copy(origin);
    live.mesh.castShadow = false;
    scene.add(live.mesh);
    const middle = vec();
    for (const { at } of line.frames) middle.addScaledVector(at, 1 / line.frames.length);
    const reach = Math.max(...line.frames.map(({ at }) => at.distanceTo(middle)));
    const stops = [
      { node: a, s: 0 },
      { node: b, s: line.length },
    ];
    const run: Run = {
      a,
      b,
      line,
      planet,
      live,
      joints,
      size,
      middle,
      reach,
      stops,
      solids: solidsAlong(line, planet),
    };
    planet.solids.push(...run.solids);
    a.links.push(run);
    b.links.push(run);
    network.runs.add(run);
    this.growing.push({ run, metres: 0, rings: 0, feet });
    this.dress(a);
    this.dress(b);
    this.changed();
    return b;
  }
  /** Makes a joint that was only pointed at real. */
  private settle(joint: Joint, line: Line, isEnd: boolean): Node {
    if (isNode(joint)) return joint;
    const node: Node = { ...joint, turn: undefined, out: joint.out ?? vec(), links: [], goals: new Map(), pulse: 0 };
    // an open end carries on in the same direction
    if (node.kind === "end") node.out.copy(line.frames[isEnd ? line.last : 0]!.way).multiplyScalar(isEnd ? 1 : -1);
    if (node.on) {
      const { run, s } = node.on;
      node.links.push(run);
      run.stops.push({ node, s });
      run.stops.sort((x, y) => x.s - y.s);
    }
    this.network.nodes.add(node);
    return node;
  }
  /** Gives a joint its look: an open mouth, a ring where two pipes meet, or a ball where one branches off. */
  private dress(node: Node) {
    this.undress(node);
    if (node.kind === "port") return;
    const { at, out, up, planet, on } = node;
    const shape = new Shape(at);
    const place = { at, way: out, up: flatten(up.clone(), out).normalize() };
    if (node.kind === "tee") {
      const main = { at, way: on!.way, up };
      shape.add("ball", main);
      shape.add("joint0", { ...main, at: at.clone().addScaledVector(main.way, -0.74) });
      shape.add("joint2", { ...main, at: at.clone().addScaledVector(main.way, 0.74) });
      shape.add("joint1", { ...place, at: at.clone().addScaledVector(out, 0.74) });
    } else if (node.links.length > 1) {
      shape.add("joint3", place);
      this.addFoot(shape, place, planet, { always: true });
    } else {
      for (const name of ["rim", "sleeve", "throat"] as const) shape.add(name, place);
      this.addFoot(shape, place, planet, { always: true });
    }
    node.mesh = stillMesh(shape.keep());
    node.mesh.position.copy(at);
    this.scene.add(node.mesh);
    node.pulse = Math.max(node.pulse, 0.8);
  }
  private undress(node: Node) {
    node.mesh?.removeFromParent();
    node.mesh?.geometry.dispose();
    node.mesh = undefined;
  }
  /** Adds a foot under a pipe when the ground is a sensible distance below (or `always`), and returns where it stands. */
  addFoot(shape: Shape, { at, way }: Frame, planet: Planet, { d = 0, level = 0, always = false } = {}) {
    const up = planet.upAt(at);
    const high = at.distanceTo(planet.centre);
    const tall = high - planet.radiusAt(up, high);
    if (!always && (tall < 0.75 || tall > 5)) return null;
    const ahead = flatten(way.clone(), up);
    if (ahead.length() < 0.3 || this.isAbovePipe(at, up, planet)) return null;
    shape.add("foot", { at, way: ahead.normalize(), up }, { level, tall: tall / CLEAR, lift: -tall, soft: 0, d });
    return at.clone().addScaledVector(up, -tall);
  }
  private isAbovePipe(at: THREE.Vector3, up: THREE.Vector3, planet: Planet) {
    const away = vec();
    for (const { planet: other, middle, reach, line } of this.network.runs) {
      if (other !== planet || middle.distanceTo(at) >= reach + 2) continue;
      for (let k = 0; k <= line.last; k += 3) {
        away.subVectors(line.frames[k]!.at, at);
        if (away.dot(up) < -0.6 && flatten(away, up).length() < 1) return true;
      }
    }
    return false;
  }

  // ---------- removing ----------
  /** The pipe that is aimed at, and how far off it is. */
  aimedAt(ray: THREE.Ray, range: number) {
    let best: { run: Run; far: number } | null = null;
    const away = vec();
    for (const run of this.network.runs) {
      if (ray.distanceToPoint(run.middle) > run.reach + 2) continue;
      for (let k = 0; k <= run.line.last; k += 2) {
        const { at } = run.line.frames[k]!;
        const far = away.subVectors(at, ray.origin).dot(ray.direction);
        if (far < 0 || far > (best?.far ?? range)) continue;
        if (ray.distanceToPoint(at) < 0.75 + far * 0.012) best = { run, far };
      }
    }
    return best;
  }
  remove(run: Run) {
    const { runs, nodes } = this.network;
    runs.delete(run);
    this.growing = this.growing.filter((growth) => growth.run !== run);
    run.live.grown = Math.min(run.live.grown, run.line.length);
    this.shrinking.push(run);
    run.planet.removeSolids(run.solids);
    this.traffic.empty(run);
    for (const { node } of run.stops) {
      node.links = node.links.filter((link) => link !== run);
      if (node.on && (node.on.run === run || node.links.length < 2)) {
        // the pipe it sat on is gone, or nothing branches off any more
        const main = node.on.run;
        main.stops = main.stops.filter((stop) => stop.node !== node);
        node.links = node.links.filter((link) => link !== main);
        node.on = undefined;
        node.kind = "end";
      }
      if (node.kind === "end" && node.links.length) {
        const [{ line, a }] = node.links as [Run];
        node.out = a === node ? line.frames[0]!.way.clone().negate() : line.frames[line.last]!.way.clone();
        this.dress(node);
      } else if (node.kind !== "port") {
        this.undress(node);
        nodes.delete(node);
      }
    }
    this.changed();
  }

  // ---------- every frame ----------
  update(dt: number, eye: THREE.Vector3) {
    this.growing = this.growing.filter((growth) => this.grow(growth, dt));
    this.shrinking = this.shrinking.filter(({ live, line }) => {
      live.grown -= dt * Math.max(60, line.length / 0.4);
      if (live.grown > 0) return true;
      live.mesh.removeFromParent();
      live.mesh.geometry.dispose();
      return false;
    });
    for (const { live, middle, reach } of this.network.runs) {
      const far = middle.distanceTo(eye) - reach;
      live.mesh.visible = far < 900;
      live.ink.visible = far < 110;
    }
    this.traffic.update(dt);
    this.traffic.show();
    for (const node of this.network.nodes) {
      node.pulse -= node.pulse * ease(7, dt);
      if (!node.mesh) continue;
      node.mesh.scale.setScalar(1 + 0.13 * Math.min(node.pulse, 1.4));
      node.mesh.visible = node.at.distanceTo(eye) < 500;
    }
  }
  /** A new pipe runs out from its start, one ring after another. Returns whether it is still busy. */
  private grow(growth: Growth, dt: number) {
    const { run } = growth;
    const { length } = run.line;
    if (growth.metres >= length) {
      growth.metres += dt * 26;
      if (growth.metres < length + 2.5) {
        run.live.grown = growth.metres;
        return true;
      }
      run.live.grown = GROWN;
      run.live.mesh.castShadow = true;
      return false;
    }
    growth.metres = Math.min(length, growth.metres + dt * Math.max(26, length / 0.85));
    run.live.grown = growth.metres;
    const rings = Math.floor(growth.metres / run.size);
    if (rings > growth.rings) {
      growth.rings = rings;
      play("clunk", rings / Math.max(4, run.joints));
    }
    growth.feet = growth.feet.filter(({ at, d }) => {
      if (d >= growth.metres) return true;
      const up = run.planet.upAt(at);
      for (let i = 0; i < 3; i++)
        this.dust.puff(at, flatten(vec().randomDirection(), up).multiplyScalar(2.2).addScaledVector(up, 0.7), 0.8, 0.6);
      return false;
    });
    if (growth.metres >= length) {
      run.b.pulse = 1.3;
      play(run.b.kind === "end" && run.b.links.length < 2 ? "set" : "join");
      if (this.isFed(run)) play("linked");
    }
    return true;
  }
  /** Whether a machine sends things through this pipe to a place that takes them. */
  private isFed(run: Run) {
    if (![...run.a.goals.keys()].some((goal) => goal !== SPILL)) return false;
    const seen = new Set<Node>();
    const look = (node: Node): boolean => {
      if (seen.has(node)) return false;
      seen.add(node);
      return !!node.hub || node.links.some((link) => link.stops.some((stop) => look(stop.node)));
    };
    return look(run.a);
  }
}

function solidsAlong(line: Line, planet: Planet) {
  const solids: Solid[] = [];
  for (let d = 0.5; d < line.length - 0.3; d += 0.42) {
    const { at } = along(line, d);
    const up = planet.upAt(at);
    solids.push({
      at: at.sub(planet.centre).addScaledVector(up, -CLEAR),
      up,
      scale: 1,
      top: CLEAR + RADIUS,
      r: BODY,
      isPipe: true,
    });
  }
  return solids;
}
