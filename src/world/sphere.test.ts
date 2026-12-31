import { expect, test } from "bun:test";
import type * as THREE from "three";
import { vec } from "../math";
import { Orbit, ORBIT } from "./orbit";
import { type Cell, CELLS, DysonSphere, honeycomb } from "./sphere";
import { SUN_AT } from "./sun";

test("a ball is made of hexagons, and twelve cells with five corners", () => {
  for (const n of [1, 2, 6]) {
    const cells = honeycomb(n);
    expect(cells.length).toBe(10 * n * n + 2);
    expect(cells.filter(({ corners }) => corners.length === 5).length).toBe(12);
    expect(cells.every(({ corners }) => corners.length === 5 || corners.length === 6)).toBe(true);
  }
});

test("neighbours share their corners, so that nothing is left open", () => {
  const uses = new Map<string, number>();
  for (const { corners } of honeycomb(4))
    for (const corner of corners) {
      const key = corner
        .toArray()
        .map((x) => Math.round(x * 1e4) + 0)
        .join();
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  expect([...uses.values()].every((count) => count === 3)).toBe(true);
});

/** Hexagons that are there at once, and a station that goes around. */
function project(guest: THREE.Vector3, seconds: number) {
  const built = new Set<Cell>();
  const shut = new Set<Cell>();
  const sphere = new DysonSphere({
    build: (cell) => built.add(cell),
    isClosed: (cell) => built.has(cell),
    shut: (cell) => shut.add(cell),
    shutness: (cell) => (shut.has(cell) ? 1 : 0),
    flash: () => {},
    clear: () => [built, shut].forEach((cells) => cells.clear()),
    update: () => {},
  });
  const orbit = new Orbit(vec(0.3, 0.4, 1));
  sphere.start(orbit.position);
  let time = 0;
  for (; time < seconds && !sphere.isComplete; time += 0.05) {
    orbit.move(0.05);
    sphere.update(0.05, guest);
  }
  return { sphere, time, orbit };
}
const FAR = vec();

test("the station reaches every side of the sun in one round", () => {
  const { sphere, time } = project(FAR, 999);
  expect(sphere.isComplete).toBe(true);
  expect(time).toBeLessThan(ORBIT.seconds);
});

test("a closed hexagon stops you on the side you came from", () => {
  const { sphere } = project(FAR, 999);
  for (const { middle } of CELLS) {
    const at = (far: number) => SUN_AT.clone().addScaledVector(middle, far);
    const [outside, inside] = [at(119), at(120)];
    sphere.push(outside, at(123));
    sphere.push(inside, at(116));
    expect(outside.distanceTo(SUN_AT)).toBeGreaterThan(120.6);
    expect(inside.distanceTo(SUN_AT)).toBeLessThan(118.6);
  }
});

test("nobody is locked in with the sun", () => {
  const { sphere } = project(SUN_AT.clone().add(vec(0, 110, 0)), 400);
  expect(sphere.count).toBe(CELLS.length - 1);
  sphere.update(1, FAR);
  sphere.update(1, FAR);
  expect(sphere.isComplete).toBe(true);
});

test("once it is turned on, the sun goes out from the far side to the station", () => {
  const { sphere, orbit } = project(FAR, 999);
  const behind = () => SUN_AT.clone().multiplyScalar(2).sub(orbit.position);
  expect(sphere.sunAt(FAR)).toBe(1);
  sphere.turnOn();
  let [before, there, here] = [1, 1, 1];
  for (let time = 0; time < 12; time += 0.05) {
    orbit.move(0.05);
    sphere.update(0.05, FAR);
    [there, here] = [sphere.sunAt(behind()), sphere.sunAt(orbit.position)];
    if (here > 0) expect(there).toBeLessThanOrEqual(here);
<<<<<<< HEAD
    expect(here).toBeLessThanOrEqual(before + 0.07); // it is made of few hexagons, so it flickers a little
=======
    expect(here).toBeLessThanOrEqual(before + 0.07);
>>>>>>> origin/claude/project-thread-09cqfc
    before = here;
  }
  expect(sphere.isShut).toBe(true);
  expect([there, here, sphere.sunAt(FAR)]).toEqual([0, 0, 0]);
  sphere.stop();
  expect(sphere.sunAt(FAR)).toBe(1);
});

test("a sphere that isn't complete can't be turned on", () => {
  const { sphere } = project(FAR, 20);
  sphere.turnOn();
  expect(sphere.isOn).toBe(false);
});
