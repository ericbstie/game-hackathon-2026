// The way from one place to another through space, around whatever is in between.
import * as THREE from "three";
import { clamp, lerp, vec } from "../math";

/** metres between the points that find their way around things, and how often they give way */
const STEP = 25;
const ROUNDS = 90;
/** how far to the right it swings, as a part of the way, so that ships don't meet head-on */
const ASIDE = 0.05;

export class Route {
  private readonly points: THREE.Vector3[];
  private readonly metres: number[] = [0];

  /** Along `out` first, and along `inwards` at the end. */
  constructor(out: THREE.Vector3[], inwards: THREE.Vector3[], obstacles: THREE.Sphere[]) {
    const between = around(out.at(-1)!, inwards[0]!, obstacles);
    const curve = new THREE.CatmullRomCurve3([...out, ...between, ...inwards], false, "centripetal");
    this.points = curve.getPoints((curve.points.length - 1) * 8);
    for (let i = 1; i < this.points.length; i++)
      this.metres.push(this.metres[i - 1]! + this.points[i]!.distanceTo(this.points[i - 1]!));
  }
  get length() {
    return this.metres.at(-1)!;
  }
  at(metres: number) {
    let low = 0;
    let high = this.metres.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.metres[middle]! <= metres) low = middle;
      else high = middle;
    }
    const [from, to] = [this.metres[low]!, this.metres[high]!];
    return vec().lerpVectors(this.points[low]!, this.points[high]!, clamp((metres - from) / (to - from || 1), 0, 1));
  }
}

/** Like a rubber band: it pulls itself straight, and what it touches pushes it out. */
function around(from: THREE.Vector3, to: THREE.Vector3, obstacles: THREE.Sphere[]) {
  const far = from.distanceTo(to);
  const steps = clamp(Math.ceil(far / STEP), 6, 90);
  const near = obstacles.reduce((a, b) => (b.distanceToPoint(from) < a.distanceToPoint(from) ? b : a));
  const right = vec().crossVectors(vec().subVectors(to, from), vec().subVectors(from, near.center));
  if (right.lengthSq() < 1) right.set(1, 0, 0);
  right.setLength(lerp(20, far * ASIDE, far > 400 ? 1 : 0));
  const points = Array.from({ length: steps + 1 }, (_, i) =>
    vec()
      .lerpVectors(from, to, i / steps)
      .addScaledVector(right, Math.sin((i / steps) * Math.PI)),
  );
  const away = vec();
  for (let round = 0; round < ROUNDS; round++)
    for (let i = 1; i < steps; i++) {
      const point = points[i]!;
      // it keeps some of its swing
      if (round % 3 === 0)
        point
          .multiplyScalar(2)
          .add(points[i - 1]!)
          .add(points[i + 1]!)
          .multiplyScalar(0.25);
      for (const { center, radius } of obstacles) {
        away.subVectors(point, center);
        if (away.lengthSq() < radius ** 2) point.copy(center).add(away.setLength(radius));
      }
    }
  return points.slice(1, -1);
}
