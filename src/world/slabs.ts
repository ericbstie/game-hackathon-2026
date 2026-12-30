// The slabs of rock that lie on a planet: flat, and solid from every side. Everything here is measured from the middle of the planet.
import * as THREE from "three";
import type { Layer } from "../assets";
import { vec } from "../math";

/** The points where `normal` · point = `far`. */
interface Side {
  normal: THREE.Vector3;
  far: number;
}

/** How wide you are, and how far above your feet that starts: whatever is lower you step onto. */
const GIRTH = 0.5;
const STEP = 0.5;

export class Slab {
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
  /** Where a line from the middle of the planet comes out of it for the last time, below a height. */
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
  /** Where a line goes in and comes out again, for every layer that it meets. */
  *cuts(from: THREE.Vector3, direction: THREE.Vector3) {
    if (!this.isNear(from, direction)) return;
    for (const sides of this.blocks) {
      let into: Cut = { far: -Infinity, normal: this.up };
      let out: Cut = { far: Infinity, normal: this.up };
      for (const { normal, far } of sides) {
        const along = normal.dot(direction);
        const gap = far - normal.dot(from);
        const at = gap / along;
        if (Math.abs(along) < 1e-9) {
          if (gap < 0) out = { far: -Infinity, normal };
        } else if (along > 0 && at < out.far) out = { far: at, normal };
        else if (along < 0 && at > into.far) into = { far: at, normal };
      }
      if (into.far < out.far) yield { into, out };
    }
  }
  /** Whether a point is in it, or as good as. */
  holds(point: THREE.Vector3) {
    return this.blocks.some((sides) => sides.every(({ normal, far }) => normal.dot(point) - far < GIRTH / 4));
  }
  /** Moves a ball out of it. Returns which way, if that was needed. */
  push(point: THREE.Vector3) {
    if (point.distanceToSquared(this.position) > (this.reach + GIRTH) ** 2) return null;
    for (const sides of this.blocks) {
      let nearest = sides[0]!;
      let off = -Infinity;
      for (const side of sides) {
        const far = side.normal.dot(point) - side.far;
        if (far > off) [off, nearest] = [far, side];
      }
      if (off >= GIRTH - 1e-6) continue;
      point.addScaledVector(nearest.normal, GIRTH - off);
      return nearest.normal;
    }
    return null;
  }
}
interface Cut {
  far: number;
  normal: THREE.Vector3;
}
const PROBE = vec();

export class Slabs {
  constructor(readonly all: Slab[] = []) {}

  /** The highest top in a direction that is no higher than `below`, as metres from the middle of the planet. */
  topAt(towards: THREE.Vector3, below = Infinity) {
    const direction = vec().copy(towards).normalize();
    let best: Cut | null = null;
    for (const slab of this.all) {
      if (!slab.isTowards(direction)) continue;
      const top = slab.exit(direction, below);
      if (top && top.far > (best?.far ?? 0)) best = top;
    }
    return best;
  }
  /** Where a ray first meets one. */
  raycast(ray: THREE.Ray) {
    let best: Cut | null = null;
    for (const slab of this.all)
      for (const { into } of slab.cuts(ray.origin, ray.direction))
        if (into.far >= 0 && into.far < (best?.far ?? Infinity)) best = into;
    return best && { far: best.far, normal: best.normal.clone() };
  }
  /** Moves someone, whose eyes are at `eyes`, along with `velocity`. Slabs in the way stop them, and they slide along. */
  move(eyes: THREE.Vector3, velocity: THREE.Vector3, dt: number, tall: number) {
    const steps = this.all.length ? Math.ceil((velocity.length() * dt) / 0.3) || 1 : 1;
    const up = vec();
    const ball = vec();
    const last = vec();
    for (let i = 0; i < steps; i++) {
      last.copy(eyes);
      eyes.addScaledVector(velocity, dt / steps);
      let isFree = false;
      // more than once, because out of one slab can be into the next
      for (let k = 0; k < 6 && !isFree; k++) {
        isFree = true;
        up.copy(eyes).normalize();
        for (const lower of [0, tall - STEP - GIRTH])
          for (const slab of this.all) {
            ball.copy(eyes).addScaledVector(up, -lower);
            const way = slab.push(ball);
            if (!way) continue;
            eyes.copy(ball).addScaledVector(up, lower);
            velocity.addScaledVector(way, Math.max(0, -velocity.dot(way)));
            isFree = false;
          }
      }
      // no room in there, not even with your shoulders against the rock
      if (!isFree && this.all.some((slab) => slab.holds(eyes))) {
        eyes.copy(last);
        velocity.set(0, 0, 0);
      }
    }
  }
}
