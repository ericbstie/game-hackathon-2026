// The space station: a carrier comes down onto its deck, the dock reaches out to it, and whatever is piped into the dock is
// pumped on board.
import * as THREE from "three";
import type { Body } from "../building/structures";
import type { Dust } from "../effects";
import { clamp, TAU, vec } from "../math";
import { enliven, type LivePipe, spoutGeometry, stillMesh } from "../pipes/paint";
import type { Stuff } from "../resources";
import { playAt } from "../sound";
import { Hold, holdWindow } from "./hold";
import { FULL, type Machine, TAKES } from "./machine";

// all in model units (4 m), as in art/models/station.py
export const DECK = { x: 0.33, z: 0 };
export const DOCK = { x: -1.36, z: -0.25 };
const DECK_TOP = 0.25;
const SCALE = 4;

/** The carrier, as in art/models/carrier.py: its size, the height of its middle, half its width and height and how much of its
 * corners is cut off, and where its ways in are. */
const CARRIER = 2.9 / SCALE;
const MIDDLE = 1.1 * CARRIER;
const HOLD = { wide: 0.76 * CARRIER, high: 0.66 * CARRIER, corner: 0.27 * CARRIER };
const PORT = { x: 0.91 * CARRIER, z: -0.66 * CARRIER };
/** where it parks, so that the way in on its left is right in front of the arm */
const PARKED = vec(DECK.x, DECK_TOP, DOCK.z - PORT.z);

/** The arm, in metres: where it starts and how far it reaches when it holds on to the carrier, and how far it slides back. */
const ARM = {
  from: DOCK.x * SCALE + 0.7,
  to: (PARKED.x - PORT.x) * SCALE,
  y: (DECK_TOP + MIDDLE) * SCALE,
  z: DOCK.z * SCALE,
  thick: 0.6,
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

/** lumps that fit in the carrier, and how many wait at the dock while it isn't there */
const ROOM = 60;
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
  const top = DECK_TOP + MIDDLE + HOLD.high;
  const wide = HOLD.wide - (Math.abs(z) < 1 ? 0 : 0.12 * CARRIER);
  const r = Array.from({ length: 24 }, (_, k) => {
    const high = Math.abs(((k + 0.5) / 24) * top - DECK_TOP - MIDDLE);
    return high > HOLD.high ? 0 : Math.min(wide, wide + HOLD.high - HOLD.corner - high);
  });
  return { x: PARKED.x, z: PARKED.z + z * CARRIER, r, top };
});

/** Adds the arm and the parked carrier to the painted station, holding on to each other. */
export function fitStation(model: THREE.Object3D, carrier: THREE.Object3D) {
  for (const side of [1, -1]) {
    // the window of a storage tank, on either side
    const pane = holdWindow(0.72);
    pane.position.set(0, 0.2, 0.18);
    pane.rotation.y = (side * TAU) / 4;
    carrier.add(pane);
  }
  carrier.position.copy(PARKED);
  carrier.scale.setScalar(CARRIER);
  model.add(carrier);
  const { from, to, y, z, thick } = ARM;
  const spouts = {
    riser: spoutGeometry(RISER),
    arm: spoutGeometry({
      path: [
        [from, y, z, thick],
        [(from + to) / 2, y, z, thick],
        [to, y, z, thick],
      ],
      out: [1, 0, 0],
    }),
  };
  for (const [name, { geometry, length }] of Object.entries(spouts)) {
    const mesh = stillMesh(geometry);
    mesh.name = name;
    mesh.scale.setScalar(1 / SCALE);
    mesh.userData.length = length;
    model.add(mesh);
  }
}

export class Station implements Machine {
  eaten = 0;
  private readonly carrier: THREE.Object3D;
  private readonly hold: Hold;
  private readonly riser: { live: LivePipe; length: number };
  private readonly arm: { live: LivePipe; length: number };
  /** what waits at the dock, and what is on its way up the back and through the arm: how far, in metres */
  private waiting: Stuff[] = [];
  private climbing: { stuff: Stuff; s: number }[] = [];
  private since = 0;
  private time = 0;
  private isLanded = false;
  private isDocked = false;

  constructor(
    private readonly model: THREE.Object3D,
    private readonly dust: Dust,
    /** Makes what has just come down solid. */
    private readonly harden: (bodies: Body[]) => void,
  ) {
    this.carrier = model.getObjectByName("carrier")!;
    this.carrier.visible = false;
    this.hold = new Hold(this.carrier, ROOM);
    this.riser = enliven(model.getObjectByName("riser") as THREE.Mesh);
    this.arm = enliven(model.getObjectByName("arm") as THREE.Mesh);
    this.slide(0);
  }

  wants(coming: number) {
    return coming < (this.isDocked ? ROOM - this.eaten : QUEUE - this.waiting.length) ? TAKES : FULL;
  }
  take(stuff: Stuff) {
    this.eaten++;
    this.waiting.push(stuff);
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
    if (!this.isDocked) this.slide(reached);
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
  /** `k` goes from 0, inside the dock, to 1, on the carrier. It shoots out and springs back a little. */
  private slide(k: number) {
    const out = k === 1 ? 1 : 1 - Math.exp(-6 * k) * Math.cos(9 * k);
    this.arm.live.mesh.position.x = (Math.min(out, 1.015) - 1) * (ARM.slide / SCALE);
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
      if (Math.random() < dt * 40) this.blow(high * SCALE);
      return;
    }
    const age = this.time - WAIT - DOWN;
    if (!this.isLanded) {
      this.isLanded = true;
      this.harden(HULL);
      carrier.position.copy(PARKED);
      carrier.rotation.set(0, 0, 0);
      playAt("land", this.model.localToWorld(PARKED.clone()), 1.5);
      for (let i = 0; i < 16; i++) this.blow(0, 1.6);
    }
    // it sinks through its legs, and comes back up
    if (age > 1.2) carrier.scale.setScalar(CARRIER);
    else {
      const tall = 1 - 0.13 * Math.exp(-4.5 * age) * Math.sin(13 * age);
      carrier.scale.set(1 + (1 - tall) * 0.4, tall, 1 + (1 - tall) * 0.4).multiplyScalar(CARRIER);
    }
  }
  /** Hot air from under the carrier, that spreads over the deck when it is close. */
  private blow(high: number, strength = 1) {
    const { quaternion } = this.model;
    const a = Math.random() * TAU;
    const way = vec(Math.sin(a), 0, Math.cos(a));
    const isLow = high < 9;
    const at = isLow
      ? vec(PARKED.x, DECK_TOP + 0.03, PARKED.z).addScaledVector(way, 0.45)
      : this.carrier.position.clone().addScaledVector(way, 0.25);
    const velocity = isLow ? way.multiplyScalar(5.5).add(vec(0, 0.7, 0)) : way.multiplyScalar(1.5).add(vec(0, -9, 0));
    this.dust.puff(
      this.model.localToWorld(at),
      velocity.applyQuaternion(quaternion).multiplyScalar(strength),
      isLow ? 1.5 : 1.9,
      isLow ? 0.8 : 0.6,
      isLow ? "#ffffff" : "#ffd9a8",
    );
  }

  /** From the dock up its back, through the arm and on board. */
  private load(dt: number) {
    this.since += dt;
    if (this.isDocked && this.waiting.length && this.since > APART) {
      this.since = 0;
      this.climbing.push({ stuff: this.waiting.shift()!, s: 0 });
    }
    const { riser, arm } = this;
    riser.live.clear();
    arm.live.clear();
    this.climbing = this.climbing.filter((lump) => {
      lump.s += SPEED * dt;
      const { s, stuff } = lump;
      riser.live.show(riser.length - s, Math.min(1, s * 2), stuff.colour);
      arm.live.show(s - riser.length, 1, stuff.colour);
      if (s < riser.length + arm.length) return true;
      this.hold.add(stuff, 0.7);
      playAt("splash", this.at(ARM.to), 0.6);
      return false;
    });
  }
}
