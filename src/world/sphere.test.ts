import { expect, test } from "bun:test";
import { honeycomb } from "./sphere";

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
