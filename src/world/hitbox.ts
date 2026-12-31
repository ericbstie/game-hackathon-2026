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
  /** Moves someone at `point`, who was at `before` and is `wide` metres around that, out of it. Returns which way, if that was needed. */
  push(point: THREE.Vector3, before: THREE.Vector3, wide?: number): THREE.Vector3 | null;
}
/** how much room you take up around your eyes, in metres */
export const BODY = 0.55;

/** Where something is and how it is turned. It is read again all the time, so it can move. */
export interface Frame {
  position: THREE.Vector3;
  turn: THREE.Quaternion;
}
type Shape = (point: THREE.Vector3) => { far: number; out: THREE.Vector3 };

/** The hitboxes of something that moves through space. */
export class Hull implements Obstacle {
  private readonly shapes: Shape[] = [];
  private parked: Shape[] = [];

  constructor(
    private readonly frame: Frame,
    private readonly scale: number,
    hitboxes: Hitbox[],
  ) {
    this.add(hitboxes);
  }
  /** `part` is for what turns on its own: where that is on the whole. */
  add(hitboxes: Hitbox[], part?: Frame) {
    for (const shape of hitboxes.map(shapeOf)) {
      this.shapes.push(part ? within(part, shape) : shape);
    }
  }

  /** What lies against it for now, in place of what was there. */
  park(hitboxes: Hitbox[]) {
    this.parked = hitboxes.map(shapeOf);
  }

  private nearest(point: THREE.Vector3) {
    const local = into(this.frame, point).divideScalar(this.scale);
    let best = { far: Infinity, out: vec() };
    for (const shape of [...this.shapes, ...this.parked]) {
      const found = shape(local);
      if (found.far < best.far) best = found;
    }
    return { far: best.far * this.scale, out: best.out.applyQuaternion(this.frame.turn) };
  }
  distanceTo(point: THREE.Vector3) {
    return this.nearest(point).far;
  }
  push(point: THREE.Vector3, _before?: THREE.Vector3, wide = BODY) {
    const { far, out } = this.nearest(point);
    if (far >= wide) return null;
    point.addScaledVector(out, wide - far);
    return out;
  }
}

const shapeOf = (hitbox: Hitbox) => ("half" in hitbox ? fromBox(hitbox) : fromTube(hitbox));
const into = ({ position, turn }: Frame, point: THREE.Vector3) =>
  vec().subVectors(point, position).applyQuaternion(turn.clone().invert());
const within =
  (part: Frame, shape: Shape): Shape =>
  (point) => {
    const { far, out } = shape(into(part, point));
    return { far, out: out.applyQuaternion(part.turn) };
  };
function fromBox({ at, half, turn = [0, 0, 0, 1] }: Box): Shape {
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
function fromTube({ from, to, r }: Tube): Shape {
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
