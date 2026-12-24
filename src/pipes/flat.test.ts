import { expect, test } from "bun:test";
import { type FlatWay, flatWays, type Point } from "./flat";

const lengthOf = (points: Point[]) =>
  points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i]![0], y - points[i]![1]), 0);
/** the way it goes at the start and the end */
const headings = (points: Point[]) => {
  const between = ([x1, y1]: Point, [x2, y2]: Point) => Math.atan2(y2 - y1, x2 - x1);
  return [between(points[0]!, points[1]!), between(points.at(-2)!, points.at(-1)!)];
};

test("straight ahead is a straight line", () => {
  const points = flatWays([0, 0], 0, [20, 0], 0)[0]!.points();
  expect(lengthOf(points)).toBeCloseTo(20);
  for (const [, y] of points) expect(y).toBeCloseTo(0);
});

test("every way starts and ends where it should, in the right direction", () => {
  const ways: FlatWay[] = flatWays([1, 2], 0.5, [18, -9], -2);
  expect(ways.length).toBeGreaterThan(5);
  for (const way of ways) {
    const points = way.points();
    const [first, last] = headings(points);
    expect(points[0]![0]).toBeCloseTo(1);
    expect(points[0]![1]).toBeCloseTo(2);
    expect(points.at(-1)).toEqual([18, -9]);
    expect(Math.cos(first! - 0.5)).toBeGreaterThan(0.98);
    expect(Math.cos(last! + 2)).toBeGreaterThan(0.98);
  }
});

test("the best way comes first", () => {
  const costs = flatWays([0, 0], 2, [10, 5], null).map(({ cost }) => cost);
  expect(costs).toEqual(costs.toSorted((a, b) => a - b));
});
