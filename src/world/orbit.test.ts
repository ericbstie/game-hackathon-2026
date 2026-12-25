import { expect, test } from "bun:test";
import { vec } from "../math";
import { Orbit, ORBIT } from "./orbit";
import { SUN_AT } from "./sun";

test("a station keeps its distance and its front to the sun, and comes back around", () => {
  for (const side of [vec(1, 0.4, -0.2), vec(0, 1, 0)]) {
    const orbit = new Orbit(side);
    const start = orbit.position.clone();
    for (let i = 0; i < 1000; i++) orbit.move(ORBIT.seconds / 1000);
    expect(orbit.position.distanceTo(start)).toBeLessThan(0.01);
    orbit.move(50);
    const inwards = vec().subVectors(SUN_AT, orbit.position);
    expect(inwards.length()).toBeCloseTo(ORBIT.far);
    expect(vec(0, 0, 1).applyQuaternion(orbit.turn).angleTo(inwards)).toBeLessThan(1e-4);
    expect(vec(0, 1, 0).applyQuaternion(orbit.turn).angleTo(orbit.up)).toBeLessThan(1e-4);
  }
});

test("someone close by stays where they are beside the station, and someone far off isn't moved", () => {
  const orbit = new Orbit(vec(1, 0, 0));
  const beside = orbit.position.clone().add(vec(10, 20, 5));
  const far = orbit.position.clone().add(vec(200, 0, 0));
  const before = { beside: beside.distanceTo(orbit.position), far: far.clone() };
  for (let i = 0; i < 100; i++) {
    orbit.move(0.1);
    orbit.carry(beside, []);
    orbit.carry(far, []);
  }
  expect(beside.distanceTo(orbit.position)).toBeCloseTo(before.beside, 3);
  expect(far.distanceTo(before.far)).toBe(0);
});
