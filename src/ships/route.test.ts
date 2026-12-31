import { expect, test } from "bun:test";
import * as THREE from "three";
import { vec } from "../math";
import { Route } from "./route";

const planet = new THREE.Sphere(vec(), 100);

test("a ship goes around the planet to a station on its other side", () => {
  const route = new Route([vec(0, 60, 0), vec(0, 110, 0)], [vec(0, -110, 0), vec(0, -60, 0)], [planet]);
  for (let metres = 60; metres < route.length - 60; metres += 5) expect(route.at(metres).length()).toBeGreaterThan(90);
  expect(route.length).toBeLessThan(600);
});

test("it flies on without a sharp turn", () => {
  const cloud = new THREE.Sphere(vec(300, 90, 0), 60);
  const route = new Route([vec(0, 60, 0), vec(0, 110, 0)], [vec(900, 110, 0), vec(900, 60, 0)], [planet, cloud]);
  const way = (metres: number) => route.at(metres + 10).sub(route.at(metres - 10));
  for (let metres = 80; metres < route.length - 80; metres += 5)
    expect(way(metres).angleTo(way(metres + 10))).toBeLessThan(0.35);
});
