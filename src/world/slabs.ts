// The slabs of rock that lie on a planet: flat, and solid from every side. Everything here is measured from the middle of the planet.
import * as THREE from "three";
import type { Layer } from "../assets";
import { vec } from "../math";
import { type Cut, GIRTH, type Rock } from "./rocks";

/** The points where `normal` · point = `far`. */
interface Side {
  normal: THREE.Vector3;
  far: number;
}

export class Slab implements Rock {
  /** the way its top faces */
  readonly up: THREE.Vector3;
  private readonly blocks: Side[][];
  /** how far it reaches from its middle, in metres */
  readonly reach: number;
  /** the directions from the middle of the planet that it can be in: around this one, up to an angle with this cosine */
  private readonly towards: THREE.Vector3;
  private readonly spread: number;

  constructor(
    readonly position: THREE.Vector3,
    readonly turn: THREE.Quaternion,
    layers: Layer[],
  ) {
    this.up = vec(0, 1, 0).applyQuaternion(turn);
    this.blocks = layers.map((layer) => this.sidesOf(layer));
    this.reach = Math.max(
      ...layers.flatMap(({ outline, bottom }) => outline.map(([x, z]) => Math.hypot(x, z, bottom))),
    );
    this.towards = position.clone().normalize();
    this.spread = Math.sqrt(Math.max(0, 1 - (this.reach / position.length()) ** 2));
  }
  private sidesOf({ outline, top, bottom }: Layer) {
    const side = (normal: THREE.Vector3, through: THREE.Vector3): Side => {
      normal.applyQuaternion(this.turn);
      return { normal, far: normal.dot(through.applyQuaternion(this.turn).add(this.position)) };
    };
    const middle = outline.reduce((sum, [x, z]) => sum.add(vec(x, 0, z)), vec()).divideScalar(outline.length);
    const walls = outline.map(([x, z], i) => {
      const [nextX, nextZ] = outline[(i + 1) % outline.length]!;
      const normal = vec(nextZ - z, 0, x - nextX).normalize();
      if (normal.dot(middle) > normal.dot(vec(x, 0, z))) normal.negate();
      return side(normal, vec(x, 0, z));
    });
    return [side(vec(0, 1, 0), vec(0, top, 0)), side(vec(0, -1, 0), vec(0, bottom, 0)), ...walls];
  }

  isTowards(direction: THREE.Vector3) {
    return this.towards.dot(direction) > this.spread;
  }
  /** Whether a line from `from` comes anywhere near it. */
  private isNear(from: THREE.Vector3, direction: THREE.Vector3) {
    const to = PROBE.subVectors(this.position, from);
    const ahead = to.dot(direction);
    return ahead > -this.reach && to.lengthSq() - ahead * ahead < this.reach ** 2;
  }
  exit(direction: THREE.Vector3, below: number) {
    let best: Cut | null = null;
    for (const sides of this.blocks) {
      let into = 0;
      let out = Infinity;
      let normal = this.up;
      for (const side of sides) {
        const along = side.normal.dot(direction);
        if (along > 0) {
          if (side.far / along < out) [out, normal] = [side.far / along, side.normal];
        } else into = Math.max(into, side.far / -Math.abs(along));
        if (into >= out) break;
      }
      if (into < out && out <= below && out > (best?.far ?? 0)) best = { far: out, normal };
    }
    return best;
  }
  enter(from: THREE.Vector3, direction: THREE.Vector3) {
    let best: Cut | null = null;
    if (!this.isNear(from, direction)) return best;
    for (const sides of this.blocks) {
      let into: Cut = { far: -Infinity, normal: this.up };
      let out = Infinity;
      for (const { normal, far } of sides) {
        const along = normal.dot(direction);
        const gap = far - normal.dot(from);
        if (Math.abs(along) < 1e-9) {
          if (gap < 0) out = -Infinity;
        } else if (along > 0) out = Math.min(out, gap / along);
        else if (gap / along > into.far) into = { far: gap / along, normal };
      }
      if (into.far >= 0 && into.far < Math.min(out, best?.far ?? Infinity)) best = into;
    }
    return best;
  }
  holds(point: THREE.Vector3) {
    return this.blocks.some((sides) => sides.every(({ normal, far }) => normal.dot(point) - far < GIRTH / 4));
  }
  push(point: THREE.Vector3, wide: number) {
    if (point.distanceToSquared(this.position) > (this.reach + wide) ** 2) return null;
    for (const sides of this.blocks) {
      let nearest = sides[0]!;
      let off = -Infinity;
      for (const side of sides) {
        const far = side.normal.dot(point) - side.far;
        if (far > off) [off, nearest] = [far, side];
      }
      if (off >= wide - 1e-6) continue;
      point.addScaledVector(nearest.normal, wide - off);
      return nearest.normal;
    }
    return null;
  }
}
const PROBE = vec();
