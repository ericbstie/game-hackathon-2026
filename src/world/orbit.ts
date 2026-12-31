// A place in orbit around the sun. Whatever is there always turns the same side to the sun.
import * as THREE from "three";
import { TAU, vec } from "../math";
import type { Place } from "./planet";
import { SUN_AT } from "./sun";

/** how far from the middle of the sun, in metres, and how long once around it takes, in seconds */
export const ORBIT = { far: 170, seconds: 180 };
/** From the first planet you look down on orbits around this at an angle, so that you see them pass in front of the sun and behind it. */
const NORTH = vec(0, 1, 0);
/** who is this close, in metres, is carried along; and from there on less and less */
const CARRY = { all: 80, none: 170 };

export class Orbit implements Place {
  readonly position = vec();
  /** the axis of the orbit */
  readonly up = vec();
  /** turns +z to the sun and +y to the north of the orbit */
  readonly turn = new THREE.Quaternion();
  private readonly step = new THREE.Quaternion();

  /** Starts on this side of the sun. */
  constructor(side: THREE.Vector3) {
    const out = vec().copy(side).normalize();
    this.position.copy(SUN_AT).addScaledVector(out, ORBIT.far);
    this.up.copy(NORTH).addScaledVector(out, -out.dot(NORTH));
    if (this.up.lengthSq() < 1e-4) this.up.set(1, 0, 0).addScaledVector(out, -out.x);
    this.up.normalize();
    const inwards = out.clone().negate();
    this.turn.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(vec().crossVectors(this.up, inwards), this.up, inwards),
    );
  }

  move(dt: number) {
    this.step.setFromAxisAngle(this.up, (dt * TAU) / ORBIT.seconds);
    around(this.position, this.step);
    this.turn.premultiply(this.step).normalize();
  }
  /** Where it will be after some seconds. */
  ahead(seconds: number) {
    const step = new THREE.Quaternion().setFromAxisAngle(this.up, (seconds * TAU) / ORBIT.seconds);
    return { position: around(this.position.clone(), step), turn: this.turn.clone().premultiply(step) };
  }
  /** Takes someone close by along on the last move, with the ways they look and go. */
  carry(position: THREE.Vector3, ways: THREE.Vector3[]) {
    const share = 1 - THREE.MathUtils.smoothstep(position.distanceTo(this.position), CARRY.all, CARRY.none);
    if (!share) return;
    const step = new THREE.Quaternion().slerp(this.step, share);
    around(position, step);
    for (const way of ways) way.applyQuaternion(step);
  }
}
const around = (position: THREE.Vector3, step: THREE.Quaternion) =>
  position.sub(SUN_AT).applyQuaternion(step).add(SUN_AT);
