import { TAU } from "../math";

export type Point = [number, number];
export interface FlatWay {
  cost: number;
  points(): Point[];
}
const RADII = [7, 5, 3.6, 2.6, 1.9, 1.4];
const STEP = 0.3;

/** A turn from 0 up to a full circle, where nearly a full circle counts as none. */
function wrap(angle: number) {
  const turn = ((angle % TAU) + TAU) % TAU;
  return turn > TAU - 1e-3 ? 0 : turn;
}
/** From a point on a circle to its middle, or back with -r. `hand` is 1 for a circle on the left of the way `angle`, -1 for the right. */
const aside = (x: number, y: number, angle: number, hand: number, r: number): Point => [
  x - Math.sin(angle) * hand * r,
  y + Math.cos(angle) * hand * r,
];

/**
 * Ways over flat ground, best first: a bend, a straight piece and another bend. It leaves in the direction `leave` and arrives in
 * the direction `arrive`, or in any when that is null. Wide bends are nicer, and short ways are too.
 */
export function flatWays([px, py]: Point, leave: number, [qx, qy]: Point, arrive: number | null): FlatWay[] {
  const ways: FlatWay[] = [];
  const gap = Math.hypot(qx - px, qy - py);
  for (const r of RADII) {
    for (const first of [1, -1]) {
      for (const second of arrive === null ? [0] : [1, -1]) {
        const [cx, cy] = aside(px, py, leave, first, r);
        const [dx, dy] = second ? aside(qx, qy, arrive!, second, r) : [qx, qy];
        const apart = Math.hypot(dx - cx, dy - cy);
        const shift = (second === first ? 0 : second ? 2 : 1) * r;
        if (apart < shift || apart < 1e-6) continue;
        const way = Math.atan2(dy - cy, dx - cx) + Math.asin((first * shift) / apart);
        const [x1, y1] = aside(cx, cy, way, -first, r);
        const [x2, y2] = second ? aside(dx, dy, way, -second, r) : [qx, qy];
        const turn1 = wrap(first * (way - leave));
        const turn2 = second ? wrap(second * (arrive! - way)) : 0;
        const straight = Math.hypot(x2 - x1, y2 - y1);
        const length = r * (turn1 + turn2) + straight;
        if (length > gap * 2 + 16) continue;
        ways.push({
          cost: length + 11 / r,
          points() {
            const list: Point[] = [];
            const bend = (x: number, y: number, from: number, turn: number, hand: number) => {
              const n = Math.ceil((r * turn) / STEP);
              for (let i = 0; i < n; i++) list.push(aside(x, y, from + (hand * turn * i) / n, -hand, r));
            };
            bend(cx, cy, leave, turn1, first);
            const n = Math.max(1, Math.ceil(straight / STEP));
            for (let i = 0; i < n; i++) list.push([x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n]);
            if (second) bend(dx, dy, way, turn2, second);
            list.push([qx, qy]);
            return list;
          },
        });
      }
    }
  }
  return ways.sort((a, b) => a.cost - b.cost);
}
