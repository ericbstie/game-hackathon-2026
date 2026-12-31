// The engine of a drill: every lump that leaves drives on what digs. On the obsidian drill it is also a stroke of the next
// of its two cylinders, which throws its cap up and puffs out of its exhaust.
import * as THREE from "three";
import type { Dust } from "../effects";
import { ease, TAU, vec, Y, type XYZ } from "../math";
import { hum } from "../sound";
import { FULL, type Machine } from "./machine";

/** The cylinders of the obsidian drill in model units: where the cap rests and the way it goes up, and the mouth of the exhaust. */
const CYLINDERS: { cap: XYZ; way: XYZ; exhaust: XYZ }[] = [
  { cap: [0.232, 2.16, 0.402], way: [0.31, 1, 0.537], exhaust: [-0.036, 2.47, 0.777] },
  { cap: [-0.232, 2.16, -0.402], way: [-0.31, 1, -0.537], exhaust: [-0.691, 2.47, -0.357] },
];
/** How fast what digs turns, in radians per second. */
const SPEEDS = {
  drill: { idle: 0, digs: 1.7, stroke: 2.8 },
  fastdrill: { idle: 0.5, digs: 3.2, stroke: 7.5 },
  electricdrill: { idle: 0.5, digs: 6.4, stroke: 10 },
};
/** seconds after its last lump that it slows down */
const PATIENCE = 3;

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
  private speed = 0;
  protected readonly digger;
  private readonly cylinders;

  constructor(
    protected readonly model: THREE.Object3D,
    private readonly dust: Dust,
    private readonly kind: keyof typeof SPEEDS,
  ) {
    this.digger = model.children.find(({ userData }) => userData.spin)!;
    this.digger.rotation.y = Math.random() * TAU;
    this.cylinders = CYLINDERS.flatMap(({ cap: rest, way, exhaust }, i) => {
      const cap = model.getObjectByName(`cap${i}`);
      const at = { rest: vec(...rest), way: vec(...way).normalize(), exhaust: vec(...exhaust) };
      return cap ? [{ cap, ...at, high: 0, speed: 0, puffs: false }] : [];
    });
  }

  wants() {
    return FULL;
  }
  take() {}

  stroke() {
    const cylinder = this.cylinders[this.strokes++ % this.cylinders.length];
    if (cylinder) [cylinder.speed, cylinder.puffs] = [3.4, true];
    this.speed = SPEEDS[this.kind].stroke;
    this.since = 0;
  }

  protected get isDigging() {
    return this.since < PATIENCE;
  }

  update(dt: number, eye: THREE.Vector3) {
    this.since += dt;
    const { idle, digs } = SPEEDS[this.kind];
    this.speed += ((this.isDigging ? digs : idle) - this.speed) * ease(2.6, dt);
    this.digger.userData.spin = this.speed;
    if (this.since < PATIENCE) hum("drill", this.model.position, 0.5 + this.speed / 15, 30);
    if (this.kind === "electricdrill") hum("electric", this.model.position, 0.8, 26);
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
