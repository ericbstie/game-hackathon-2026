// The engine of the obsidian drill: every lump that leaves is a stroke of the next of its two cylinders. It throws its
// cap up, puffs out of its exhaust and drives the crown of blades on.
import * as THREE from "three";
import type { Dust } from "../effects";
import { ease, TAU, vec, Y, type XYZ } from "../math";
import { FULL, type Machine } from "./machine";

/** The cylinders in model units: where the cap rests and the way it goes up, and the mouth of the exhaust. */
const CYLINDERS: { cap: XYZ; way: XYZ; exhaust: XYZ }[] = [
  { cap: [0.232, 2.16, 0.402], way: [0.31, 1, 0.537], exhaust: [-0.036, 2.47, 0.777] },
  { cap: [-0.232, 2.16, -0.402], way: [-0.31, 1, -0.537], exhaust: [-0.691, 2.47, -0.357] },
];
/** how fast the crown turns when it has nothing to do, while it digs, and right after a stroke, in radians per second */
const IDLE = 0.5;
const DIGS = 3.2;
const STROKE = 7.5;
/** seconds after its last stroke that it slows down */
const PATIENCE = 1.6;

export function fitEngine(model: THREE.Object3D, cap: THREE.Object3D) {
  for (const [i, { cap: at, way }] of CYLINDERS.entries()) {
    const one = cap.clone();
    one.name = `cap${i}`;
    one.position.set(...at);
    one.quaternion.setFromUnitVectors(Y, vec(...way).normalize());
    model.add(one);
  }
}

export class Engine implements Machine {
  eaten = 0;
  private strokes = 0;
  private since = Infinity;
  private speed = IDLE;
  private readonly crown;
  private readonly cylinders;

  constructor(
    private readonly model: THREE.Object3D,
    private readonly dust: Dust,
  ) {
    this.crown = model.children.find(({ userData }) => userData.spin)!;
    this.crown.rotation.y = Math.random() * TAU;
    this.cylinders = CYLINDERS.map(({ cap, way, exhaust }, i) => ({
      cap: model.getObjectByName(`cap${i}`)!,
      rest: vec(...cap),
      way: vec(...way).normalize(),
      exhaust: vec(...exhaust),
      high: 0,
      speed: 0,
      puffs: false,
    }));
  }

  wants() {
    return FULL;
  }
  take() {}

  stroke() {
    const cylinder = this.cylinders[this.strokes++ % this.cylinders.length]!;
    cylinder.speed = 3.4;
    cylinder.puffs = true;
    this.speed = STROKE;
    this.since = 0;
  }

  update(dt: number, eye: THREE.Vector3) {
    this.since += dt;
    this.speed += ((this.since < PATIENCE ? DIGS : IDLE) - this.speed) * ease(2.6, dt);
    this.crown.userData.spin = this.speed;
    if (this.model.position.distanceTo(eye) > 160) return;
    for (const cylinder of this.cylinders) {
      const { cap, rest, way, exhaust } = cylinder;
      if (cylinder.puffs)
        this.dust.puff(
          this.model.localToWorld(exhaust.clone()),
          way.clone().add(Y).transformDirection(this.model.matrixWorld).multiplyScalar(1.7),
          1.1,
          1,
          "#ffe0bd",
        );
      cylinder.puffs = false;
      cylinder.speed -= (cylinder.high * 190 + cylinder.speed * 9) * dt;
      cylinder.high += cylinder.speed * dt;
      // it lands on its cylinder and bounces
      if (cylinder.high < 0) [cylinder.high, cylinder.speed] = [0, Math.abs(cylinder.speed) * 0.35];
      cap.position.copy(rest).addScaledVector(way, cylinder.high);
    }
  }
}
