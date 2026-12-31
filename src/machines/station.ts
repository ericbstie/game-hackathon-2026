// The space station: a ship lies on its deck, and the dock holds on to it. Whatever is piped into the dock is pumped on board, and
// what the ship brought goes out through the pipe at the side.
import * as THREE from "three";
import type { Body } from "../building/structures";
import { vec } from "../math";
import { enliven, type LivePipe, spoutGeometry, stillMesh } from "../pipes/paint";
import { COLOURS, entriesOf, type Resource } from "../resources";
import { APART, Dock } from "../ships/dock";
import type { Ship } from "../ships/ship";
import { addArm, Arm, CARRIER, HOLD, PORT, type Reach } from "./carrier";
import { FULL, type Machine, type Source, TAKES } from "./machine";

// all in model units (4 m), as in art/models/station.py
export const DECK = { x: 0.33, z: 0 };
export const DOCK = { x: -1.36, z: -0.25 };
const DECK_TOP = 0.25;
const SCALE = 4;

/** The carrier, in the units of the station. */
const SIZE = CARRIER / SCALE;
const MIDDLE = HOLD.middle * SIZE;
/** where it lies, so that the way in on its left is right in front of the arm */
const PARKED = vec(DECK.x, DECK_TOP, DOCK.z - PORT[2] * SIZE);

const ARM: Reach = {
  from: DOCK.x * SCALE + 0.7,
  to: (PARKED.x - PORT[0] * SIZE) * SCALE,
  y: (DECK_TOP + MIDDLE) * SCALE,
  z: DOCK.z * SCALE,
  slide: 1.9,
};
/** The pipe up the back of the dock that leads to it, from its top to its foot. */
const RISER = {
  path: [
    [DOCK.x * SCALE - 1.1, ARM.y + 0.5, ARM.z, 0.46],
    [DOCK.x * SCALE - 1.75, ARM.y + 0.4, ARM.z, 0.46],
    [DOCK.x * SCALE - 2.05, ARM.y - 0.2, ARM.z, 0.46],
    [DOCK.x * SCALE - 2.05, 3.1, ARM.z, 0.46],
    [DOCK.x * SCALE - 1.95, 1.8, ARM.z, 0.46],
  ] as [number, number, number, number][],
};

/** how many lumps wait at the dock while no ship is there, and how many of what a ship brought */
const QUEUE = 6;
/** metres a second */
const SPEED = 6.5;

/** What you bump into when a ship is there: its hull, in slices along its length. */
const HULL: Body[] = [-1, -0.55, 0, 0.55, 1.05].map((z) => {
  const top = HOLD.middle + HOLD.high;
  const ground = DECK_TOP / SIZE;
  const wide = HOLD.wide - (Math.abs(z) < 1 ? 0 : 0.12);
  const r = Array.from({ length: 24 }, (_, k) => {
    const high = Math.abs(((k + 0.5) / 24) * (ground + top) - ground - HOLD.middle);
    return high > HOLD.high ? 0 : Math.min(wide, wide + HOLD.high - HOLD.corner - high) * SIZE;
  });
  return { x: PARKED.x, z: PARKED.z + z * SIZE, r, top: DECK_TOP + top * SIZE };
});

/** Adds the arm and the parked carrier to the painted station, holding on to each other. */
export function fitStation(model: THREE.Object3D, carrier: THREE.Object3D) {
  carrier.position.copy(PARKED);
  carrier.scale.setScalar(SIZE);
  model.add(carrier);
  const { geometry, length } = spoutGeometry(RISER);
  const riser = stillMesh(geometry);
  riser.name = "riser";
  riser.scale.setScalar(1 / SCALE);
  riser.userData.length = length;
  model.add(riser);
  addArm(model, ARM, SCALE);
}

export class Station implements Machine, Source {
  eaten = 0;
  readonly every = APART;
  readonly dock: Dock;
  /** the ship that comes with it, as a model */
  readonly ship: THREE.Object3D;
  own: Ship | null = null;
  private readonly riser: { live: LivePipe; length: number };
  /** what waits at the dock, what is on its way up the back, how far, in metres, and what came out of a ship */
  private waiting: Resource[] = [];
  private climbing: { resource: Resource; s: number }[] = [];
  private brought: Resource[] = [];
  private since = 0;

  constructor(
    model: THREE.Object3D,
    /** Makes a ship solid that lies on its deck, or nothing. */
    harden: (bodies: Body[]) => void,
    name: string,
  ) {
    this.ship = model.getObjectByName("carrier")!;
    this.ship.removeFromParent();
    this.riser = enliven(model.getObjectByName("riser") as THREE.Mesh);
    const at = PARKED.clone().multiplyScalar(SCALE);
    this.dock = new Dock(name, {
      frame: { position: model.position, turn: model.quaternion },
      at,
      turn: new THREE.Quaternion(),
      out: [vec(0, 28, 0), vec(0, 52, 14)].map((way) => way.add(at)),
      aside: vec(20, 21, 4).add(at),
      arm: new Arm(model, ARM, SCALE),
      takes: () => true,
      accepts: (_, coming) => this.brought.length + coming.length < QUEUE,
      take: (resource) => this.brought.push(resource),
      harden: (isThere) => harden(isThere ? HULL : []),
    });
  }

  wants(_: Resource, { length: coming }: Resource[]) {
    const room = QUEUE + Math.max(0, this.dock.room - this.climbing.length);
    return coming + this.waiting.length < room ? TAKES : FULL;
  }
  take(resource: Resource) {
    this.eaten++;
    this.waiting.push(resource);
  }
  offers() {
    return [...new Set(this.brought)];
  }
  draw(resource: Resource) {
    this.brought.splice(this.brought.indexOf(resource), 1);
  }
  /** Everything in it and in its own ship. */
  get inside() {
    const load = this.own ? entriesOf(this.own.counts) : [];
    return [
      ...load.flatMap(([resource, count]) => Array.from({ length: count }, () => resource)),
      ...this.waiting,
      ...this.climbing.map(({ resource }) => resource),
      ...this.brought,
      ...this.dock.lumpsInside,
    ];
  }
  shake(strength: number) {
    if (this.dock.isHolding) this.dock.ship!.shake(strength);
  }
  get words() {
    const { ship, isHolding } = this.dock;
    if (!ship) return "No cargo ship at the dock";
    if (!isHolding) return `A cargo ship is ${ship.isLeaving(this.dock) ? "leaving" : "coming in"}`;
    if (ship.out < 1)
      return this.brought.length < QUEUE ? "Unloading the ship" : "Connect a pipe to take out what the ship brought";
    if (!ship.room) return "The ship is full";
    return ship.room < ship.space
      ? `Loading the ship, ${ship.space - ship.room} of ${ship.space}`
      : "Connect a pipe to its dock";
  }

  /** From the dock up its back, through the arm and on board. */
  update(dt: number) {
    this.since += dt;
    if (this.waiting.length && this.since > APART && this.dock.room > this.climbing.length) {
      this.since = 0;
      this.climbing.push({ resource: this.waiting.shift()!, s: 0 });
    }
    const { live, length } = this.riser;
    live.clear();
    this.climbing = this.climbing.filter((lump) => {
      lump.s += SPEED * dt;
      live.show(length - lump.s, Math.min(1, lump.s * 2), COLOURS[lump.resource]);
      if (lump.s < length) return true;
      this.dock.load(lump.resource);
      return false;
    });
    this.dock.update(dt);
  }
}
