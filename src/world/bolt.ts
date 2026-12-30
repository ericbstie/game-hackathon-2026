// Lightning that turned to glass: straight pieces that you can climb on, and that a harvester can take its charge from.
import * as THREE from "three";
import { clamp, vec, type XYZ } from "../math";
import { Mass } from "./mass";

/** A straight piece with six flat sides, in metres from the foot of its bolt, y up. */
export interface Piece {
  from: XYZ;
  to: XYZ;
  /** half as thick as it is, at both ends */
  r: [number, number];
  /** a harvester fits around it */
  slot?: boolean;
}
export interface BoltFile {
  position: XYZ;
  quaternion: [number, number, number, number];
  /** how many of the pieces a harvester fits around; those come first */
  slots: number;
  /** from, to, r */
  pieces: number[][];
}

/** Twigs that are thinner than this don't stop you. */
const THIN = 0.12;
/** how many pieces to look at together */
const FEW = 12;

interface Few {
  middle: THREE.Vector3;
  reach: number;
  pieces: { from: THREE.Vector3; way: THREE.Vector3; long: number; r: [number, number] }[];
}

export class Bolt extends Mass {
  readonly pieces: Piece[];
  readonly position: THREE.Vector3;
  readonly turn: THREE.Quaternion;
  readonly reach: number;
  protected readonly middle: THREE.Vector3;
  protected readonly spread: number;
  private readonly bunches: Few[] = [];

  constructor({ position, quaternion, slots, pieces }: BoltFile) {
    super();
    this.position = vec(...position);
    this.turn = new THREE.Quaternion(...quaternion);
    this.pieces = pieces.map(([a, b, c, d, e, f, start, end], i) => ({
      from: [a!, b!, c!],
      to: [d!, e!, f!],
      r: [start!, end!],
      ...(i < slots ? { slot: true } : {}),
    }));
    const thick = this.pieces.filter(({ r }) => Math.max(...r) > THIN);
    const box = new THREE.Box3();
    for (let i = 0; i < thick.length; i += FEW) {
      const around = new THREE.Box3();
      const few = thick.slice(i, i + FEW).map(({ from, to, r }) => {
        const [a, b] = [this.at(from), this.at(to)];
        for (const end of [a, b]) around.expandByPoint(end);
        const way = b.clone().sub(a);
        return { from: a, way, long: way.lengthSq(), r };
      });
      around.expandByScalar(1.8);
      box.union(around);
      const { center, radius } = around.getBoundingSphere(new THREE.Sphere());
      this.bunches.push({ middle: center, reach: radius, pieces: few });
    }
    const { center, radius } = box.getBoundingSphere(new THREE.Sphere());
    this.middle = center;
    this.reach = radius;
    this.spread = Math.sqrt(Math.max(0, 1 - (radius / center.length()) ** 2));
  }

  /** A place on it as measured from the middle of the planet. */
  at(place: XYZ) {
    return vec(...place)
      .applyQuaternion(this.turn)
      .add(this.position);
  }

  distanceTo(point: THREE.Vector3) {
    let best = Infinity;
    for (const { middle, reach, pieces } of this.bunches) {
      const beside = point.distanceTo(middle) - reach;
      if (beside >= best) continue;
      // far enough to tell
      if (beside > 3) {
        best = beside;
        continue;
      }
      for (const { from, way, long, r } of pieces) {
        const [x, y, z] = [point.x - from.x, point.y - from.y, point.z - from.z];
        const k = clamp((x * way.x + y * way.y + z * way.z) / long, 0, 1);
        const off = Math.hypot(x - k * way.x, y - k * way.y, z - k * way.z);
        best = Math.min(best, off - r[0] - (r[1] - r[0]) * k);
      }
    }
    return best;
  }
}
