// What you bump into in open space: simple shapes, in the units of the model they belong to.
import * as THREE from "three";
import { clamp, vec, type XYZ } from "../math";

export interface Box {
  at: XYZ;
  /** from its middle to its sides */
  half: XYZ;
  /** how it is turned: a quaternion */
  turn?: [number, number, number, number];
}
/** Round, with round ends. */
export interface Tube {
  from: XYZ;
  to: XYZ;
  r: number;
}
export type Hitbox = Box | Tube;

/** Something solid in open space. */
export interface Obstacle {
  /** how far off its surface is, in metres; less than nothing inside */
  distanceTo(point: THREE.Vector3): number;
  /** Moves someone at `point`, who was at `before`, out of it. Returns which way, if that was needed. */
  push(point: THREE.Vector3, before: THREE.Vector3): THREE.Vector3 | null;
}
/** how much room you take up around your eyes, in metres */
export const BODY = 0.55;

/** The hitboxes of something that moves through space: `frame` is where it is at any time. */
export class Hull implements Obstacle {
  private readonly shapes: ((point: THREE.Vector3) => { far: number; out: THREE.Vector3 })[];

  constructor(
    private readonly frame: { position: THREE.Vector3; turn: THREE.Quaternion },
    private readonly scale: number,
    hitboxes: Hitbox[],
  ) {
    this.shapes = hitboxes.map((hitbox) => ("half" in hitbox ? fromBox(hitbox) : fromTube(hitbox)));
  }

  private nearest(point: THREE.Vector3) {
    const { position, turn } = this.frame;
    const local = vec().subVectors(point, position).applyQuaternion(turn.clone().invert()).divideScalar(this.scale);
    let best = { far: Infinity, out: vec() };
    for (const shape of this.shapes) {
      const found = shape(local);
      if (found.far < best.far) best = found;
    }
    return { far: best.far * this.scale, out: best.out.applyQuaternion(turn) };
  }
  distanceTo(point: THREE.Vector3) {
    return this.nearest(point).far;
  }
  push(point: THREE.Vector3) {
    const { far, out } = this.nearest(point);
    if (far >= BODY) return null;
    point.addScaledVector(out, BODY - far);
    return out;
  }
}

function fromBox({ at, half, turn = [0, 0, 0, 1] }: Box) {
  const middle = vec(...at);
  const size = vec(...half);
  const turned = new THREE.Quaternion(...turn);
  const back = turned.clone().invert();
  return (point: THREE.Vector3) => {
    const p = vec().subVectors(point, middle).applyQuaternion(back);
    const out = p.clone().sub(p.clone().clamp(size.clone().negate(), size));
    let far = out.length();
    if (far > 0) out.divideScalar(far);
    else {
      // inside: out through the nearest side
      const room = (["x", "y", "z"] as const).map((axis) => ({ axis, deep: size[axis] - Math.abs(p[axis]) }));
      const { axis, deep } = room.reduce((a, b) => (a.deep < b.deep ? a : b));
      out[axis] = p[axis] < 0 ? -1 : 1;
      far = -deep;
    }
    return { far, out: out.applyQuaternion(turned) };
  };
}
function fromTube({ from, to, r }: Tube) {
  const start = vec(...from);
  const along = vec(...to).sub(start);
  const long = Math.max(along.lengthSq(), 1e-9);
  return (point: THREE.Vector3) => {
    const out = vec().subVectors(point, start);
    out.addScaledVector(along, -clamp(out.dot(along) / long, 0, 1));
    const far = out.length();
    return { far: far - r, out: far ? out.divideScalar(far) : vec(0, 1, 0) };
  };
}
