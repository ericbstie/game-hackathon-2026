// The space station: a carrier comes down onto its deck, the dock reaches out to it, and whatever is piped into the dock is
// pumped on board.
import * as THREE from "three";
import type { Body } from "../building/structures";
import type { Dust } from "../effects";
import { clamp, TAU, vec } from "../math";
import { enliven, type LivePipe, spoutGeometry, stillMesh } from "../pipes/paint";
import { COLOURS, type Resource } from "../resources";
import { playAt } from "../sound";
import { addArm, Arm, CARRIER, Carrier, HOLD, HOVER, PORT, type Reach, ROOM } from "./carrier";
import { Hold } from "./hold";
import { FULL, type Machine, TAKES } from "./machine";

// all in model units (4 m), as in art/models/station.py
export const DECK = { x: 0.33, z: 0 };
export const DOCK = { x: -1.36, z: -0.25 };
const DECK_TOP = 0.25;
const SCALE = 4;

/** The carrier, in the units of the station. */
const SIZE = CARRIER / SCALE;
const MIDDLE = HOLD.middle * SIZE;
/** where it parks, so that the way in on its left is right in front of the arm */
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

/** how many lumps wait at the dock while the carrier isn't there */
const QUEUE = 6;
/** metres a second, and seconds between two lumps */
const SPEED = 6.5;
const APART = 0.38;
/** seconds before the carrier comes, how long it takes to come down, and how long until the arm goes out and holds on */
const WAIT = 0.9;
const DOWN = 4.2;
const REST = 0.5;
const REACH = 0.7;
/** how high up it starts, in metres */
const HIGH = 90;

/** What you bump into when the carrier is there: its hull, in slices along its length. */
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

export class Station implements Machine {
  eaten = 0;
  private readonly carrier: THREE.Object3D;
  private readonly ship: Carrier;
  private readonly hold: Hold;
  private readonly riser: { live: LivePipe; length: number };
  private readonly arm: Arm;
  /** what waits at the dock, and what is on its way up the back and through the arm: how far, in metres */
  private waiting: Resource[] = [];
  private climbing: { resource: Resource; s: number }[] = [];
  private since = 0;
  private time = 0;
  private isLanded = false;
  private isDocked = false;

  constructor(
    private readonly model: THREE.Object3D,
    dust: Dust,
    /** Makes what has just come down solid. */
    private readonly harden: (bodies: Body[]) => void,
  ) {
    this.carrier = model.getObjectByName("carrier")!;
    this.carrier.visible = false;
    this.ship = new Carrier(this.carrier, dust);
    this.hold = new Hold(this.carrier, ROOM);
    this.riser = enliven(model.getObjectByName("riser") as THREE.Mesh);
    this.arm = new Arm(model, ARM, SCALE);
  }

  wants(_: Resource, { length: coming }: Resource[]) {
    return coming < (this.isDocked ? ROOM - this.eaten : QUEUE - this.waiting.length) ? TAKES : FULL;
  }
  take(resource: Resource) {
    this.eaten++;
    this.waiting.push(resource);
  }
  shake(strength: number) {
    if (this.isLanded) this.hold.shake(strength);
  }
  get words() {
    if (!this.isDocked) return "The carrier is coming in";
    if (this.eaten >= ROOM) return "The carrier is full";
    return this.eaten ? `Loading the carrier, ${this.eaten} of ${ROOM}` : "Connect a pipe to its dock";
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.comeDown(dt);
    const reached = clamp((this.time - WAIT - DOWN - REST) / REACH, 0, 1);
    if (!this.isDocked) this.arm.slide(reached);
    if (reached === 1 && !this.isDocked) {
      this.isDocked = true;
      playAt("join", this.at(ARM.to));
      this.hold.shake(0.5);
    }
    this.load(dt);
    this.hold.update(dt, this.model.getWorldPosition(vec()).distanceTo(eye) < 260);
  }

  /** Somewhere along the arm, in the world. */
  private at(x: number) {
    return this.model.localToWorld(vec(x, ARM.y, ARM.z).divideScalar(SCALE));
  }

  private comeDown(dt: number) {
    const k = (this.time - WAIT) / DOWN;
    const { carrier } = this;
    if (k < 0) return;
    if (!carrier.visible) {
      carrier.visible = true;
      playAt("descend", this.model.localToWorld(PARKED.clone()), 1.4);
    }
    if (k < 1) {
      // fast at first, and the last bit slowly, with its nose up
      const left = 1 - k;
      const high = (HIGH * left ** 2.6) / SCALE;
      carrier.position.copy(PARKED).add(vec(0, high, -0.7 * high * left));
      carrier.rotation.set(-0.35 * left, 0.5 * left ** 2, 0.04 * Math.sin(this.time * 2.3) * left);
      this.ship.fly(dt, 0.25 + 0.75 * left ** 0.6, clamp(1 - (high * SCALE) / HOVER, 0, 1));
      return;
    }
    if (!this.isLanded) {
      this.isLanded = true;
      this.harden(HULL);
      carrier.position.copy(PARKED);
      carrier.rotation.set(0, 0, 0);
      playAt("land", this.model.localToWorld(PARKED.clone()), 1.5);
    }
    this.ship.fly(dt, 0, 1);
  }

  /** From the dock up its back, through the arm and on board. */
  private load(dt: number) {
    this.since += dt;
    if (this.isDocked && this.waiting.length && this.since > APART) {
      this.since = 0;
      this.climbing.push({ resource: this.waiting.shift()!, s: 0 });
    }
    const { riser, arm } = this;
    riser.live.clear();
    arm.live.clear();
    this.climbing = this.climbing.filter((lump) => {
      lump.s += SPEED * dt;
      const { s, resource } = lump;
      const colour = COLOURS[resource];
      riser.live.show(riser.length - s, Math.min(1, s * 2), colour);
      arm.live.show(s - riser.length, 1, colour);
      if (s < riser.length + arm.length) return true;
      this.hold.add(resource, 0.7);
      playAt("splash", this.at(ARM.to), 0.6);
      return false;
    });
  }
}
