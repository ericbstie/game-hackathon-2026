import { expect, test } from "bun:test";
import * as THREE from "three";
import { vec } from "../math";
import { Carving } from "./carving";
import { Rocks } from "./rocks";

const EYE = 1.7;
const SIZE = 41;
/** A block of 14 metres on a planet of 60 m, with a hall of 8 by 4 metres that goes right through it along x. */
function hall() {
  const box = (x: number, y: number, z: number, [a, b, c]: [number, number, number]) => {
    const [i, j, k] = [Math.abs(x) - a, Math.abs(y) - b, Math.abs(z) - c];
    return Math.hypot(Math.max(i, 0), Math.max(j, 0), Math.max(k, 0)) + Math.min(Math.max(i, j, k), 0);
  };
  const distances = new Int8Array(SIZE ** 3);
  for (let i = 0; i < distances.length; i++) {
    const [x, y, z] = [i % SIZE, Math.floor(i / SIZE) % SIZE, Math.floor(i / SIZE ** 2)].map((n) => n / 2 - 10);
    const far = Math.max(box(x!, y!, z!, [7, 7, 7]), -box(x!, y!, z!, [20, 2, 4]));
    distances[i] = Math.max(-127, Math.min(127, Math.round(far * 50)));
  }
  const file = { low: [-10, -10, -10], cell: 0.5, size: [SIZE, SIZE, SIZE], unit: 0.02 } as const;
  const rock = new Carving(
    { ...file, low: [...file.low], size: [...file.size], position: [0, 70, 0], quaternion: [0, 0, 0, 1] },
    distances,
  );
  return new Rocks([rock]);
}

test("it has a floor inside, and a roof to stand on", () => {
  const rocks = hall();
  expect(rocks.topAt(vec(0, 1, 0))!.far).toBeCloseTo(77, 1);
  for (const inTheHallOrItsRoof of [70, 72, 72.1, 76])
    expect(rocks.topAt(vec(0, 1, 0), inTheHallOrItsRoof)!.far).toBeCloseTo(68, 1);
  const [roof, floor] = rocks.floorsAt(vec(0, 1, 0));
  expect(roof).toBeCloseTo(77, 1);
  expect(floor).toBeCloseTo(68, 1);
});

test("a ray meets the roof from both sides, and goes through the hall", () => {
  const rocks = hall();
  const hit = (from: THREE.Vector3, way: THREE.Vector3) => rocks.raycast(new THREE.Ray(from, way));
  expect(hit(vec(0, 90, 0), vec(0, -1, 0))!.far).toBeCloseTo(13, 1);
  const ceiling = hit(vec(0, 70, 0), vec(0, 1, 0))!;
  expect(ceiling.far).toBeCloseTo(2, 1);
  expect(ceiling.normal.y).toBeCloseTo(-1, 1);
  expect(hit(vec(-30, 70, 0), vec(1, 0, 0))).toBeNull();
});

test("you walk through the hall, but not through a wall", () => {
  const walk = (z: number) => {
    const eyes = vec(-12, 68 + EYE, z);
    const velocity = vec();
    for (let i = 0; i < 300; i++) rocks.move(eyes, velocity.set(6, 0, 0), 1 / 60, EYE);
    return eyes.x;
  };
  const rocks = hall();
  expect(walk(0)).toBeCloseTo(18, 0);
  expect(walk(5.5)).toBeLessThan(-7);
});
