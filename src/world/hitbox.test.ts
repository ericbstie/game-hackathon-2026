import { expect, test } from "bun:test";
import * as THREE from "three";
import { vec } from "../math";
import { BODY, Hull } from "./hitbox";

const quarter = new THREE.Quaternion().setFromAxisAngle(vec(0, 1, 0), Math.PI / 2);

test("a box pushes you out through its nearest side, wherever it is and however it is turned", () => {
  const hull = new Hull({ position: vec(10, 0, 0), turn: quarter }, 2, [{ at: [1, 0, 0], half: [1, 1, 3] }]);
  // turned a quarter, the box is 12 m along x and 4 m along z, around (10, 0, -2)
  expect(hull.distanceTo(vec(18, 0, -2))).toBeCloseTo(2);
  const point = vec(10, 0, -0.2);
  expect(hull.push(point)!.z).toBeCloseTo(1);
  expect(point.z).toBeCloseTo(BODY);
  expect(hull.push(vec(10, 0, 1))).toBeNull();
});

test("a tube is round all along", () => {
  const hull = new Hull({ position: vec(), turn: new THREE.Quaternion() }, 1, [
    { from: [0, 0, 0], to: [0, 4, 0], r: 1 },
  ]);
  expect(hull.distanceTo(vec(3, 2, 0))).toBeCloseTo(2);
  expect(hull.distanceTo(vec(0, 7, 0))).toBeCloseTo(2);
});

test("a part that turns takes what you bump into with it", () => {
  const hull = new Hull({ position: vec(10, 0, 0), turn: quarter }, 2, []);
  const part = { position: vec(0, 1, 0), turn: new THREE.Quaternion() };
  hull.add([{ at: [0, 0, 3], half: [1, 1, 1] }], part);
  expect(hull.distanceTo(vec(19, 2, 0))).toBeCloseTo(1);
  part.turn.copy(quarter);
  expect(hull.distanceTo(vec(10, 2, -9))).toBeCloseTo(1);
  const point = vec(10, 2, -8.2);
  expect(hull.push(point)!.z).toBeCloseTo(-1);
  expect(point.z).toBeCloseTo(-8 - BODY);
});
