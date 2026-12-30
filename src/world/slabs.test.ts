import { expect, test } from "bun:test";
import * as THREE from "three";
import type { Layer } from "../assets";
import { vec } from "../math";
import { Rocks } from "./rocks";
import { Slab } from "./slabs";

const EYE = 1.7;
/** Ten metres square and two thick, with its middle this high above a planet of 60 m, leaning by so many degrees. */
const square = (high: number, lean = 0, x = 0) => {
  const outline: Layer["outline"] = [
    [-5, -5],
    [5, -5],
    [5, 5],
    [-5, 5],
  ];
  const turn = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), (lean * Math.PI) / 180);
  return new Slab(vec(x, 60 + high, 0), turn, [{ outline, top: 0, bottom: -2 }]);
};
/** Walks for some seconds from `x`, with feet this high, and returns where that ends. */
function walk(slabs: Rocks, x: number, high: number, speed = 6, seconds = 2) {
  const eyes = vec(x, 60 + high + EYE, 0);
  const velocity = vec();
  for (let t = 0; t < seconds; t += 1 / 60) {
    velocity.set(speed, 0, 0);
    slabs.move(eyes, velocity, 1 / 60, EYE);
  }
  return eyes;
}

test("the ground is the highest slab, or the highest one that is not above you", () => {
  const slabs = new Rocks([square(0), square(6)]);
  expect(slabs.topAt(vec(0, 1, 0))!.far).toBeCloseTo(66);
  expect(slabs.topAt(vec(0, 60, 0))!.far).toBeCloseTo(66);
  expect(slabs.topAt(vec(0, 1, 0), 61)!.far).toBeCloseTo(60);
  expect(slabs.topAt(vec(1, 0, 0))).toBeNull();
});

test("a ray meets the side that it comes from", () => {
  const slabs = new Rocks([square(3)]);
  const hit = (from: THREE.Vector3, way: THREE.Vector3) => slabs.raycast(new THREE.Ray(from, way));
  expect(hit(vec(0, 70, 0), vec(0, -1, 0))).toMatchObject({ far: 7, normal: { y: 1 } });
  expect(hit(vec(-9, 62, 0), vec(1, 0, 0))).toMatchObject({ far: 4, normal: { x: -1 } });
  expect(hit(vec(-9, 60, 0), vec(1, 0, 0))).toBeNull();
});

test("the side of a slab stops you, also when you fly fast", () => {
  const slabs = new Rocks([square(1.5)]);
  expect(Math.abs(walk(slabs, -9, 0).x + 5.5)).toBeLessThan(0.15);
  expect(Math.abs(walk(slabs, -30, 0, 120).x + 5.5)).toBeLessThan(0.15);
});

test("you walk under a slab when there is room, and not when there isn't", () => {
  expect(walk(new Rocks([square(4.5)]), -9, 0).x).toBeGreaterThan(2);
  expect(walk(new Rocks([square(3.5)]), -9, 0).x).toBeLessThan(-5);
});

test("a low step doesn't stop you", () => {
  expect(walk(new Rocks([square(0.45)]), -9, 0).x).toBeGreaterThan(2);
});
