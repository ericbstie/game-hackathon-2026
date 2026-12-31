// A rock of any shape: all it knows is how far a point is from its surface.
import * as THREE from "three";
import { vec } from "../math";
import { type Cut, GIRTH, type Rock } from "./rocks";

/** The furthest that a ray looks, in metres. */
const FAR = 150;
/** how far to either side to feel which way the surface faces, in metres */
const FEEL = 0.35;

export abstract class Mass implements Rock {
  /** the middle of what is around it from the middle of the planet, and how far it reaches from there */
  abstract readonly middle: THREE.Vector3;
  abstract readonly reach: number;
  /** the smallest cosine of the angle to its middle that can still meet it */
  protected abstract readonly spread: number;

  /** How far a point is from the surface, or less when it is further than a few metres. Less than 0 is inside. */
  abstract distanceTo(point: THREE.Vector3): number;
  /** The way out of it from here. */
  private normalAt(point: THREE.Vector3) {
    const normal = vec();
    const p = vec();
    for (const axis of ["x", "y", "z"] as const) {
      p.copy(point)[axis] += FEEL;
      const more = this.distanceTo(p);
      p[axis] -= 2 * FEEL;
      normal[axis] = more - this.distanceTo(p);
    }
    return normal.lengthSq() > 1e-8 ? normal.normalize() : normal.copy(point).normalize();
  }

  isTowards(direction: THREE.Vector3) {
    return this.middle.dot(direction) > this.middle.length() * this.spread;
  }
  exit(direction: THREE.Vector3, below: number) {
    const lowest = this.middle.length() - this.reach;
    let far = Math.min(below, this.middle.length() + this.reach);
    const point = vec();
    const distance = (lower = 0) => this.distanceTo(point.copy(direction).multiplyScalar(far - lower));
    // what is above that height as well doesn't count, and neither does its underside
    if (distance() < 0 || distance(0.1) > distance())
      for (let d = distance(); d < 0.05; d = distance()) if ((far -= Math.max(0.05, -d)) < lowest) return null;
    let d = distance();
    for (; d > 0.01; d = distance()) if ((far -= Math.max(0.02, d * 0.9)) < lowest) return null;
    far -= d;
    return { far, normal: this.normalAt(point.copy(direction).multiplyScalar(far)) };
  }
  enter(from: THREE.Vector3, direction: THREE.Vector3) {
    // straight past it
    const to = vec().subVectors(this.middle, from);
    const along = Math.max(0, to.dot(direction));
    if (to.addScaledVector(direction, -along).lengthSq() > this.reach ** 2) return null;
    const point = vec();
    let isOut = false;
    for (let far = 0; far < FAR;) {
      const d = this.distanceTo(point.copy(from).addScaledVector(direction, far));
      if (isOut && d < 0.01) return { far, normal: this.normalAt(point) } satisfies Cut;
      isOut ||= d > 0;
      far += Math.max(0.02, Math.abs(d) * 0.9);
    }
    return null;
  }
  holds(point: THREE.Vector3) {
    return this.distanceTo(point) < GIRTH / 4;
  }
  push(point: THREE.Vector3, wide: number) {
    const d = this.distanceTo(point);
    if (d >= wide - 1e-3) return null;
    const normal = this.normalAt(point);
    point.addScaledVector(normal, wide - d);
    return normal;
  }
}
