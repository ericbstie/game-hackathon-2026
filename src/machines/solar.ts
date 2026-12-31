// The solar station: it goes around the sun and projects the Dyson sphere around it. A carrier comes alongside, and what is in
// it is pumped out while the sphere grows: whatever you put in goes into that carrier. Once the sphere is complete, the lever on
// the station turns it on, and that blocks the sun.
import * as THREE from "three";
import { HEXAGON, PACE } from "../balance";
import { clamp, ease, TAU, vec, type XYZ, Y } from "../math";
import { COLOURS, entriesOf, nameOf, type Resource, type Sieve, sum } from "../resources";
import { play, playAt } from "../sound";
import type { Frame, Hitbox } from "../world/hitbox";
import { CELLS, type DysonSphere } from "../world/sphere";
import { addArm, addWindows, Arm, CARRIER, CARRIER_HITBOXES, Engines, HOLD, PORT, type Reach, ROOM } from "./carrier";
import { Hold } from "./hold";
import { FULL, type Tank, TAKES } from "./machine";

// all in model units (4 m), as in art/models/solar.py, which has the sun ahead and 30 degrees up. +z of the game is straight at
// the sun, so the station leans towards it, and there is light on its deck.
const SCALE = 4;
const LEAN = new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), TAU / 12);
/** Where the projector turns, and the middle of its lens from there, as in art/models/projector.py. */
export const PROJECTOR: XYZ = [0, 2.05, 0];
const LENS = vec(0, 0, 1.34);
const SUN_UP = TAU / 12;

/** Where the lever turns, how far up its grip is from there, and how it stands before and after you pull it towards you. */
const HINGE: XYZ = [0, 0.47, 1.85];
const GRIP = vec(0, 0.475, 0);
const LEVER = { up: 0.3, down: -1.36 };
/** seconds in which it gives way a little, in which it comes down, and until its flash leaves for the sphere */
const GIVES = 0.16;
const FALLS = 0.44;
const SPARKS = 0.35;

const DOCK = { x: 3.1, top: -0.12, face: 1.86, arm: -0.31 };
const SIZE = CARRIER / SCALE;
/** where the carrier parks, so that the way in on its left is right in front of the arm */
const PARKED = vec(DOCK.x, DOCK.top, DOCK.arm - PORT[2] * SIZE);
const ARM: Reach = {
  from: (DOCK.face - 0.42) * SCALE,
  to: (PARKED.x - PORT[0] * SIZE) * SCALE,
  y: (DOCK.top + HOLD.middle * SIZE) * SCALE,
  z: DOCK.arm * SCALE,
  slide: 2.2,
};

/** seconds before the carrier comes, how long it takes to come in, and how long until the arm goes out and holds on */
const WAIT = 0.9;
const COMES = 5.5;
const REST = 0.4;
const REACH = 0.7;
/** where the carrier comes from, in metres from where it parks */
const FROM = vec(95, 40, -60);
/** seconds the projector takes to turn to the sun, and metres a second in the arm */
const TURN = 1.8;
const SPEED = 5;
/** metres between two lumps for the same hexagon */
const GAP = 0.35;
/** the hexagons that it keeps ready, with what is on its way through the arm */
const AHEAD = 4;

const turned = (axis: THREE.Vector3, angle: number) => new THREE.Quaternion().setFromAxisAngle(axis, angle);
const box = (at: XYZ, half: XYZ, turn = new THREE.Quaternion()): Hitbox => ({ at, half, turn: turn.toArray() });
const tube = (from: XYZ, to: XYZ, r: number): Hitbox => ({ from, to, r });
/** The same thing `n` times around the y axis; `make` gets how far around it is. */
const around = (n: number, make: (turn: THREE.Quaternion, at: (x: number, y: number, z: number) => XYZ) => Hitbox) =>
  Array.from({ length: n }, (_, i) => {
    const turn = turned(Y, (i * TAU) / n);
    return make(turn, (x, y, z) => vec(x, y, z).applyQuaternion(turn).toArray());
  });
/** Something with six sides, `wide` from its middle to two of them, is three boxes across each other. */
const six = ([x, y, z]: XYZ, wide: number, half: number, lean = new THREE.Quaternion()) =>
  [-1, 0, 1].map((i) =>
    box([x, y, z], [wide, half, wide / Math.sqrt(3)], lean.clone().multiply(turned(Y, (i * TAU) / 6))),
  );
/** Turns what is in the frame of the art to that of the game. */
function leaned(hitbox: Hitbox): Hitbox {
  const lean = (at: XYZ) =>
    vec(...at)
      .applyQuaternion(LEAN)
      .toArray();
  if (!("half" in hitbox)) return { from: lean(hitbox.from), to: lean(hitbox.to), r: hitbox.r };
  const turn = LEAN.clone().multiply(new THREE.Quaternion(...(hitbox.turn ?? [0, 0, 0, 1])));
  return { at: lean(hitbox.at), half: hitbox.half, turn: turn.toArray() };
}

/** The horn has six sides too, but around z. */
const PROJECTOR_HITBOXES: Hitbox[] = [
  tube([0, 0, -0.42], [0, 0, 0], 0.46),
  tube([0, 0, 0.3], [0, 0, 0.62], 0.4),
  box([0, 0, 0.88], [0.62, 0.52, 0.14]),
  box([0, 0, 1.28], [0.8, 0.42, 0.28]),
  box([0, 0, 1.28], [0.58, 0.8, 0.28]),
];
const LEVER_HITBOXES: Hitbox[] = [box([0, 0.2, 0], [0.18, 0.2, 0.05]), tube([-0.21, 0.475, 0], [0.21, 0.475, 0], 0.06)];
const WING: XYZ = [-3.14, 0.1, 0];
export const SOLAR_HITBOXES: Hitbox[] = [
  // the spindle, with its fins and blades
  ...six([0, 0, 0], 0.8, 1.42),
  ...six([0, 1.57, 0], 0.55, 0.17),
  tube([0, -1.3, 0], [0, -1.6, 0], 0.55),
  tube([0, -1.6, 0], [0, -3.4, 0], 0.32),
  ...around(3, (turn, at) => box(at(0, -1.1, -0.8), [0.06, 0.4, 0.38], turn)),
  ...around(3, (turn, at) => box(at(0, -1.8, -0.55), [0.06, 0.3, 0.34], turn)),
  ...around(3, (turn, at) => box(at(0, -2.45, -0.35), [0.05, 0.35, 0.2], turn)),
  ...[1, -1].flatMap((side) => [
    box([side * 0.835, 0.55, -0.04], [0.07, 1.17, 0.44]),
    box([side * 0.835, 2.1, -0.13], [0.06, 0.4, 0.35]),
    box([side * 0.835, 2.8, -0.35], [0.05, 0.4, 0.13]),
    box([side * 0.835, -0.96, -0.15], [0.06, 0.36, 0.33]),
    box([side * 0.835, -1.65, -0.35], [0.05, 0.4, 0.13]),
  ]),
  // the ring with its spokes, and what the lever stands on
  ...around(6, (turn, at) => box(at(1.56, -0.08, 0), [0.24, 0.32, 1.02], turn)),
  ...around(6, (_, at) => tube(at(0, -0.1, 0.8), at(0, -0.1, 1.4), 0.11)),
  box([0, 0.24, 1.72], [0.25, 0.12, 0.27]),
  box([0, 0.42, 1.85], [0.21, 0.12, 0.07]),
  // the dock with its arm
  box([1.58, 0.65, -0.31], [0.28, 0.6, 0.36]),
  tube([0.8, ARM.y / SCALE, DOCK.arm], [ARM.to / SCALE, ARM.y / SCALE, DOCK.arm], 0.17),
  ...six([DOCK.x, -0.29, 0], 1.24, 0.17),
  box([1.86, -0.26, 0], [0.24, 0.085, 0.52]),
  ...[1, -1].map((side) => tube([0.5, -1.1, side * 0.24], [2.95, -0.44, side * 0.52], 0.07)),
  // the wing
  ...[-1, 0, 1].map((row) => {
    const turn = turned(vec(1, 0, 0), -SUN_UP);
    const middle = vec(0, row * 0.73, 0).applyQuaternion(turn);
    return box(middle.add(vec(...WING)).toArray(), [row ? 0.83 : 1.25, 0.41, 0.06], turn);
  }),
  tube([-1.7, -0.08, 0], WING, 0.1),
  tube([-0.5, -1.1, 0], WING, 0.07),
].map(leaned);
/** What you bump into when the carrier is there. */
const PARKED_HITBOXES = CARRIER_HITBOXES.map((hitbox) => {
  const place = (at: XYZ) =>
    vec(...at)
      .multiplyScalar(SIZE)
      .add(PARKED)
      .toArray();
  return leaned(
    "half" in hitbox
      ? {
          ...hitbox,
          at: place(hitbox.at),
          half: vec(...hitbox.half)
            .multiplyScalar(SIZE)
            .toArray(),
        }
      : { from: place(hitbox.from), to: place(hitbox.to), r: hitbox.r * SIZE },
  );
});

/** Points the projector at the sun, puts the lever and the carrier in their places, and leans it all towards the sun. */
export function fitSolar(model: THREE.Object3D, carrier: THREE.Object3D, lever: THREE.Object3D) {
  const projector = model.getObjectByName("projector")!;
  projector.rotation.set(-SUN_UP, 0, 0, "YXZ");
  addWindows(carrier);
  carrier.position.copy(PARKED);
  carrier.scale.setScalar(SIZE);
  lever.position.set(...HINGE);
  lever.rotation.x = LEVER.up;
  const station = new THREE.Group();
  station.add(...model.children, carrier, lever);
  addArm(station, ARM, SCALE);
  station.quaternion.copy(LEAN);
  model.add(station);
}

/** A lamp of its own for a part that glows. */
function lampOf(part: THREE.Object3D) {
  const glass = part.children.find(
    (child): child is THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> =>
      child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial,
  )!;
  return (glass.material = glass.material.clone());
}

export class SolarStation implements Tank {
  eaten = 0;
  isOpen = false;
  readonly note = `One hexagon takes ${entriesOf(HEXAGON)
    .map(([part, count]) => `${count} ${nameOf(part).toLowerCase()}`)
    .join(" and ")}. Click what you carry to put it in`;
  readonly sieves: { in: Sieve; out: Sieve } = { in: new Set(), out: new Set() };
  readonly every = Infinity;
  /** where the grip of the lever is */
  readonly lever = vec();
  private readonly switch_: THREE.Object3D;
  private readonly switchLamp: THREE.MeshBasicMaterial;
  private readonly switchAt = { position: vec(...HINGE).applyQuaternion(LEAN), turn: new THREE.Quaternion() };
  /** seconds since the lever was pulled */
  private pulled: number | null = null;
  private heard = 0;
  private readonly projector: THREE.Object3D;
  private readonly carrier: THREE.Object3D;
  private readonly lamp: THREE.MeshBasicMaterial;
  private readonly engines: Engines;
  private readonly hold: Hold;
  private readonly arm: Arm;
  private readonly lens = vec();
  /** where the projector is on the station, for what you bump into */
  private readonly aim = { position: vec(), turn: new THREE.Quaternion() };
  /** what is on its way out of the carrier: how far along the arm, in metres */
  private lumps: { resource: Resource; s: number; isLast: boolean }[] = [];
  /** the hexagons that left the carrier, and those that the projector can make now */
  private pumped = 0;
  private ready = 0;
  private wait = 0;
  private time = 0;
  private isDocked = false;
  /** since when it turns to the sun, and whether it has */
  private woken = Infinity;
  private isAimed = false;
  private light = 0;
  private count = 0;
  /** how far it jumped back, in model units, and how fast that changes */
  private kick = 0;
  private kicked = 0;

  constructor(
    model: THREE.Object3D,
    private readonly sphere: DysonSphere,
    /** Makes something solid. `part` is where it is, if it moves. */
    private readonly harden: (hitboxes: Hitbox[], part?: Frame) => void,
  ) {
    this.projector = model.getObjectByName("projector")!;
    this.lamp = lampOf(this.projector);
    this.switch_ = model.getObjectByName("lever")!;
    this.switchLamp = lampOf(this.switch_);
    this.projector.rotation.x = -TAU / 4;
    this.carrier = model.getObjectByName("carrier")!;
    this.carrier.visible = false;
    this.engines = new Engines(this.carrier);
    this.hold = new Hold(this.carrier, ROOM);
    this.arm = new Arm(model, ARM, SCALE);
    this.harden(PROJECTOR_HITBOXES, this.aim);
    this.harden(LEVER_HITBOXES, this.switchAt);
    this.shine();
  }

  get counts() {
    return this.hold.counts;
  }
  /** all that the rest of the sphere takes */
  get space() {
    return (CELLS.length - this.pumped) * sum(HEXAGON);
  }
  roomFor(resource: Resource, coming: Resource[]) {
    const wanted = (CELLS.length - this.pumped) * (HEXAGON[resource] ?? 0);
    return Math.max(0, wanted - this.counts[resource] - coming.filter((other) => other === resource).length);
  }
  wants(resource: Resource, coming: Resource[]) {
    return this.roomFor(resource, coming) ? TAKES : FULL;
  }
  take(resource: Resource) {
    this.eaten++;
    this.hold.add(resource, 0.4);
  }
  handle(resource: Resource, by: number) {
    this.eaten += Math.max(0, by);
    this.counts[resource] += by;
    this.hold.shake(1);
    playAt("splash", this.lens, 0.6);
  }
  offers() {
    return [];
  }
  draw() {}
  get words() {
    if (!this.isDocked) return "The carrier is coming in";
    if (this.woken < Infinity && !this.isAimed) return "Turning to the sun";
    if (this.sphere.isShut) return "The Dyson sphere is on";
    if (this.pulled !== null) return "Turning on the Dyson sphere";
    if (this.sphere.isComplete) return "The Dyson sphere is complete. Pull the lever";
    const isBusy = this.canPump || this.ready || this.lumps.length;
    const missing = entriesOf(HEXAGON).filter(([part, count]) => this.counts[part] < count);
    const done = `${Math.floor(this.sphere.share * 100)}%`;
    return isBusy || !missing.length
      ? `Projecting the Dyson sphere, ${done}`
      : `Needs ${missing.map(([part]) => nameOf(part).toLowerCase()).join(" and ")} for the Dyson sphere, ${done}`;
  }

  /** Whether the lever does something: only once, when the sphere is complete. */
  get canPull() {
    return this.isAimed && this.sphere.isComplete && this.pulled === null;
  }
  pull() {
    if (!this.canPull) return;
    this.pulled = 0;
    this.sphere.onShut = (share) => this.hearShut(share);
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.throw(dt);
    this.comeIn(dt);
    this.pump(dt);
    this.turn(dt);
    this.findLens();
    this.shine();
    this.hold.update(dt, this.lens.distanceTo(eye) < 260);
  }
  remove() {
    this.sphere.stop();
  }

  /** The lever gives way a little, comes down into its jaws and bounces there. Then the projector sends its flash. */
  private throw(dt: number) {
    const { rotation } = this.switch_;
    if (this.pulled === null) {
      this.switchLamp.color.setScalar(this.canPull ? 1.05 + 0.5 * Math.sin(this.time * 4) : 0.3);
    } else {
      const before = this.pulled;
      const now = (this.pulled += dt);
      const passes = (moment: number) => before < moment && now >= moment;
      const hit = GIVES + FALLS;
      if (now < GIVES) rotation.x = LEVER.up + 0.09 * Math.sin((now / GIVES) * Math.PI);
      else if (now < hit) rotation.x = LEVER.up + (LEVER.down - LEVER.up) * ((now - GIVES) / FALLS) ** 2.4;
      else rotation.x = LEVER.down + 0.16 * Math.exp(-9 * (now - hit)) * Math.abs(Math.sin(19 * (now - hit)));
      this.switchLamp.color.setScalar(now < hit ? 1 : 1.15 + 2.5 * Math.exp(-3 * (now - hit)));
      if (passes(hit)) playAt("throw", this.lever, 1.5);
      if (passes(hit + SPARKS)) {
        this.light = 4;
        this.kicked += 3;
        playAt("charge", this.lens, 2);
        this.sphere.turnOn();
      }
    }
    this.switch_.localToWorld(this.lever.copy(GRIP));
    this.switchAt.turn.copy(LEAN).multiply(this.switch_.quaternion);
  }
  /** One sound for every few hexagons, lower and lower, and a deep one for the last. */
  private hearShut(share: number) {
    if (share === 1) return play("blackout", 1);
    if (this.time - this.heard < 0.085) return;
    this.heard = this.time;
    play("shutter", 1 - share);
  }

  /** The carrier swings in from the side, and the arm reaches out to it. */
  private comeIn(dt: number) {
    if (this.isDocked) return;
    const { carrier } = this;
    const k = (this.time - WAIT) / COMES;
    if (k < 0) return;
    if (!carrier.visible) {
      carrier.visible = true;
      playAt("descend", carrier.getWorldPosition(vec()), 1.2);
    }
    // fast at first, and the last bit slowly and straight from the side
    const left = Math.max(0, 1 - k);
    carrier.position
      .copy(FROM)
      .multiply(vec(left ** 1.9, left ** 2.6, left ** 3))
      .divideScalar(SCALE)
      .add(PARKED);
    carrier.rotation.set(-0.12 * left, 0.9 * left ** 1.6, 0.35 * Math.sin(Math.min(1, left * 1.4) * Math.PI) * left);
    this.engines.burn(left ** 0.6, dt);
    const reached = clamp((this.time - WAIT - COMES - REST) / REACH, 0, 1);
    this.arm.slide(reached);
    if (reached < 1) return;
    this.isDocked = true;
    this.harden(PARKED_HITBOXES);
    this.hold.shake(0.5);
    playAt("join", carrier.getWorldPosition(vec()));
  }

  /** Whether there is enough in the carrier for another hexagon. */
  private get canPump() {
    return this.pumped < CELLS.length && entriesOf(HEXAGON).every(([part, count]) => this.counts[part] >= count);
  }
  /** What a hexagon is made of goes from the carrier through the arm. The first one wakes the projector. */
  private pump(dt: number) {
    if (!this.isDocked) return;
    this.wait -= dt;
    const onItsWay = this.lumps.filter(({ isLast }) => isLast).length;
    if (this.wait <= 0 && this.canPump && this.ready + onItsWay < AHEAD) {
      const parts = entriesOf(HEXAGON).flatMap(([part, count]) => Array.from({ length: count }, () => part));
      for (const [i, part] of parts.entries()) {
        this.hold.take(0.15, part);
        this.lumps.push({ resource: part, s: this.arm.length + i * GAP, isLast: i === parts.length - 1 });
      }
      this.pumped++;
      this.wait = 1 / PACE;
    }
    const { live } = this.arm;
    live.clear();
    this.lumps = this.lumps.filter((lump) => {
      lump.s -= SPEED * dt;
      if (lump.s < this.arm.length) live.show(lump.s, 1, COLOURS[lump.resource]);
      if (lump.s > 0) return true;
      if (lump.isLast) this.ready++;
      if (this.woken === Infinity) this.woken = this.time;
      playAt("gulp", this.lens, 0.4);
      return false;
    });
  }

  private turn(dt: number) {
    const { rotation, position } = this.projector;
    if (!this.isAimed) {
      const k = clamp((this.time - this.woken) / TURN, 0, 1);
      // slowly at first, and a little too far before it stops
      const done = k * k * (3 - 2 * k) + 0.05 * Math.sin(k * Math.PI) * Math.sin(k * 9);
      rotation.x = -TAU / 4 + (TAU / 4 - SUN_UP) * done;
      if (k < 1) return;
      this.isAimed = true;
      this.findLens();
      this.sphere.start(this.lens, () => {
        if (!this.ready) return false;
        this.ready--;
        return true;
      });
      playAt("linked", this.lens);
      return;
    }
    if (this.sphere.count !== this.count) {
      this.count = this.sphere.count;
      this.light = 1.6;
      this.kicked += 1.1;
      playAt("pane", this.lens, 0.7);
    }
    this.light += (1 - this.light) * ease(5, dt);
    // to the hexagon it is making, and back to the middle when all are there
    const way = this.sphere.newest
      ? this.projector.parent!.worldToLocal(this.sphere.newest.clone()).sub(vec(...PROJECTOR))
      : vec(0, Math.sin(SUN_UP), Math.cos(SUN_UP));
    const aside = Math.atan2(way.x, way.z);
    const up = Math.atan2(way.y, Math.hypot(way.x, way.z));
    rotation.y += (aside - rotation.y) * ease(7, dt);
    rotation.x += (-up - rotation.x) * ease(7, dt);
    this.kicked += (-this.kick * 260 - this.kicked * 20) * dt;
    this.kick = clamp(this.kick + this.kicked * dt, -0.05, 0.12);
    position
      .set(0, 0, -this.kick)
      .applyEuler(rotation)
      .add(vec(...PROJECTOR));
  }
  /** The station moves, and its lens and what you bump into with it. */
  private findLens() {
    this.projector.updateWorldMatrix(true, false);
    this.projector.localToWorld(this.lens.copy(LENS));
    this.aim.position.copy(this.projector.position).applyQuaternion(LEAN);
    this.aim.turn.copy(LEAN).multiply(this.projector.quaternion);
  }
  /** Dark until it projects, and a flash for every hexagon. */
  private shine() {
    this.lamp.color.setScalar(0.35 + 0.75 * this.light);
  }
}
