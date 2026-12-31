// What lies on a planet that is more than a height of its ground: you can stand on it, walk under it and bump into it from
// every side. Everything here is measured from the middle of the planet.
import * as THREE from "three";
import { vec } from "../math";

/** How wide you are, and how far above your feet that starts: whatever is lower you step onto. */
export const GIRTH = 0.5;
const STEP = 0.5;
/** the room above a floor that a pipe needs, in metres, and how many floors to look for */
const HEADROOM = 1.8;
const FLOORS = 6;

/** Where a line goes into a rock or comes out of it, and the way the rock faces there. */
export interface Cut {
  far: number;
  normal: THREE.Vector3;
}
export interface Rock {
  /** Whether a line from the middle of the planet can meet it. */
  isTowards(direction: THREE.Vector3): boolean;
  /** Where a line from the middle of the planet comes out of it for the last time, below a height. */
  exit(direction: THREE.Vector3, below: number): Cut | null;
  /** Where a line first goes into it. */
  enter(from: THREE.Vector3, direction: THREE.Vector3): Cut | null;
  /** Whether a point is in it, or as good as. */
  holds(point: THREE.Vector3): boolean;
  /** Moves a ball `wide` metres around a point out of it. Returns which way, if that was needed. */
  push(point: THREE.Vector3, wide: number): THREE.Vector3 | null;
}

export class Rocks {
  constructor(readonly all: Rock[] = []) {}

  /** The highest top in a direction that is no higher than `below`, as metres from the middle of the planet. */
  topAt(towards: THREE.Vector3, below = Infinity) {
    const direction = vec().copy(towards).normalize();
    let best: Cut | null = null;
    for (const rock of this.all) {
      if (!rock.isTowards(direction)) continue;
      const top = rock.exit(direction, below);
      if (top && top.far > (best?.far ?? 0)) best = top;
    }
    return best;
  }
  /** All the tops in a direction with room for a pipe above them, from high to low. */
  floorsAt(direction: THREE.Vector3) {
    const floors: number[] = [];
    const above = vec();
    let top = this.topAt(direction);
    for (let i = 0; i < FLOORS && top; i++) {
      const { far } = top;
      if (![0.3, HEADROOM / 2, HEADROOM].some((high) => this.holds(above.copy(direction).setLength(far + high))))
        floors.push(far);
      top = this.topAt(direction, far - HEADROOM);
    }
    return floors;
  }
  holds(point: THREE.Vector3) {
    return this.all.some((rock) => rock.holds(point));
  }
  /** Where a ray first meets one. */
  raycast(ray: THREE.Ray) {
    let best: Cut | null = null;
    for (const rock of this.all) {
      const into = rock.enter(ray.origin, ray.direction);
      if (into && into.far < (best?.far ?? Infinity)) best = into;
    }
    return best && { far: best.far, normal: best.normal.clone() };
  }
  /** Moves someone, whose eyes are at `eyes`, along with `velocity`. Rocks in the way stop them, and they slide along. */
  move(eyes: THREE.Vector3, velocity: THREE.Vector3, dt: number, tall: number, wide = GIRTH) {
    const steps = this.all.length ? Math.ceil((velocity.length() * dt) / 0.3) || 1 : 1;
    const up = vec();
    const ball = vec();
    const last = vec();
    for (let i = 0; i < steps; i++) {
      last.copy(eyes);
      eyes.addScaledVector(velocity, dt / steps);
      let isFree = false;
      // more than once, because out of one rock can be into the next
      for (let k = 0; k < 6 && !isFree; k++) {
        isFree = true;
        up.copy(eyes).normalize();
        for (const lower of [0, tall - STEP - wide])
          for (const rock of this.all) {
            ball.copy(eyes).addScaledVector(up, -lower);
            const way = rock.push(ball, wide);
            if (!way) continue;
            eyes.copy(ball).addScaledVector(up, lower);
            velocity.addScaledVector(way, Math.max(0, -velocity.dot(way)));
            isFree = false;
          }
      }
      // no room in there, not even with your shoulders against the rock
      if (!isFree && this.holds(eyes)) {
        eyes.copy(last);
        velocity.set(0, 0, 0);
      }
    }
  }
}
