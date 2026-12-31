import { expect, test } from "bun:test";
import type { Resource } from "../resources";
import { Lab, type Rig } from "./lab";
import type { Run } from "./network";

const count = ({ got }: Rig, resource?: Resource) => got.filter((one) => !resource || one === resource).length;
/** Whether each of them got the same, give or take one or two. */
const isEven = (counts: number[]) => Math.min(...counts) > 5 && Math.max(...counts) - Math.min(...counts) <= 2;

/** A tank that sends ore and obsidian through one pipe to another tank. */
function setUp() {
  const lab = new Lab();
  const from = lab.drill(0.5, "ore", "obsidian");
  const to = lab.tank();
  lab.pipe(from.ports[0]!, to.ports[0]!);
  return { lab, from: from.sieves, to: to.sieves, got: to.got };
}

test("only sends what the filter of the exit lets out", () => {
  const { lab, got, from } = setUp();
  from.out.add("obsidian");
  lab.play(5);
  expect(new Set(got)).toEqual(new Set(["obsidian"]));
});

test("only sends what the filter of the entry lets in, and nothing when they have nothing in common", () => {
  const { lab, got, to } = setUp();
  to.in.add("obsidian");
  lab.play(5);
  expect(new Set(got)).toEqual(new Set(["obsidian"]));
  const other = setUp();
  other.to.in.add("obsidian");
  other.from.out.add("ore");
  other.lab.play(5);
  expect(other.got).toEqual([]);
});

test("what is on its way when the filter changes doesn't get past it", () => {
  const { lab, got, to } = setUp();
  lab.play(1);
  to.in.add("magma");
  lab.traffic.reconsider();
  lab.play(5);
  expect(got).toEqual([]);
  expect(lab.spilled.length).toBeGreaterThan(0);
});

test("two pipes to the same machine are both used", () => {
  const lab = new Lab();
  const drill = lab.drill();
  const tank = lab.tank(2);
  const pipes = drill.ports.map((port, i) => lab.pipe(port, tank.ports[i]!, 13 + i * 10));
  const sent = pipes.map(() => new Set());
  lab.play(60, () => pipes.forEach((run, i) => lab.lumpsIn(run).forEach(({ lump }) => sent[i]!.add(lump))));
  expect(isEven(sent.map(({ size }) => size))).toBe(true);
});

test("takes turns wherever pipes part, also as fast as an electric drill digs", () => {
  for (const every of [0.6, 2.4]) {
    const lab = new Lab();
    const [near, middle, far] = [lab.tank(), lab.tank(), lab.tank()];
    const main = lab.pipe(lab.drill(every).ports[0]!, far.ports[0]!, 20);
    lab.pipe(lab.tee(main, 5), near.ports[0]!);
    lab.pipe(lab.tee(main, 12), middle.ports[0]!);
    lab.play(60);
    expect(isEven([count(near), count(middle) + count(far)])).toBe(true);
    expect(Math.abs(count(middle) - count(far))).toBeLessThan(2);
  }
});

test("ore and magma through the same pipe are shared out one by one, so every mixing chamber gets both", () => {
  const lab = new Lab();
  const [left, right] = [lab.tank(), lab.tank()];
  const main = lab.pipe(left.ports[0]!, right.ports[0]!, 20);
  lab.pipe(lab.drill(2.4, "ore").ports[0]!, lab.tee(main, 8));
  lab.pipe(lab.drill(2.4, "magma").ports[0]!, lab.tee(main, 12));
  lab.play(60);
  expect(isEven([left, right].flatMap((tank) => [count(tank, "ore"), count(tank, "magma")]))).toBe(true);
});

test("the same thing never goes both ways through a pipe", () => {
  for (const later of [0, 1.2, 2]) {
    const lab = new Lab();
    const [first, second] = [lab.drill(), lab.drill()];
    const [left, right] = [lab.tank(), lab.tank()];
    lab.pipe(first.ports[0]!, left.ports[0]!);
    const between = lab.pipe(first.ports[1]!, second.ports[0]!);
    lab.play(later);
    lab.pipe(second.ports[1]!, right.ports[0]!);
    let clashes = 0;
    lab.play(90, () => {
      if (new Set(lab.lumpsIn(between).map(({ way }) => way)).size > 1) clashes++;
    });
    expect(clashes).toBe(0);
    expect(Math.abs(count(left) - count(right))).toBeLessThan(5);
  }
});

test("goes against the flow when nothing else takes it", () => {
  const lab = new Lab();
  const [first, second] = [lab.drill(), lab.drill()];
  const [left, right] = [lab.tank(1, 5), lab.tank()];
  lab.pipe(first.ports[0]!, left.ports[0]!);
  lab.pipe(first.ports[1]!, second.ports[0]!);
  lab.pipe(second.ports[1]!, right.ports[0]!);
  lab.play(60);
  expect(count(left)).toBe(5);
  expect(count(right)).toBeGreaterThan(38);
});

test("lumps that come together stay apart, and none of them gets lost", () => {
  const lab = new Lab();
  const tank = lab.tank();
  const main = lab.pipe(lab.drill().ports[0]!, tank.ports[0]!, 30);
  for (const s of [10, 14, 18]) lab.pipe(lab.drill().ports[0]!, lab.tee(main, s), s);
  let closest = Infinity;
  const all = new Set();
  lab.play(60, () => {
    const lumps = lab.lumpsIn(main).sort((a, b) => a.s - b.s);
    lumps.forEach(({ s, lump }, i) => {
      all.add(lump);
      if (i) closest = Math.min(closest, s - lumps[i - 1]!.s);
    });
  });
  // where one joins, the next one behind it still has to make room
  expect(closest).toBeGreaterThan(0);
  expect(count(tank)).toBe(all.size - lab.lumpsIn(main).length);
  expect(count(tank)).toBeGreaterThan(80);
});

test("a branch that fills up leaves the rest to the others, and one that is full sends nothing on", () => {
  const lab = new Lab();
  const [small, large] = [lab.tank(1, 8), lab.tank(1, 30)];
  const main = lab.pipe(lab.drill(0.6).ports[0]!, small.ports[0]!, 20);
  lab.pipe(lab.tee(main, 8), large.ports[0]!);
  lab.play(60);
  expect([count(small), count(large)]).toEqual([8, 30]);
  expect(lab.spilled).toEqual([]);
});

test("spills from every open end in turn, but only what nothing takes", () => {
  const lab = new Lab();
  const main = lab.pipe(lab.drill().ports[0]!, lab.node(), 20);
  const tee = lab.tee(main, 10);
  lab.pipe(tee, lab.node(), 6);
  lab.play(60);
  expect(isEven([...Map.groupBy(lab.spilled, (node) => node).values()].map(({ length }) => length / 5))).toBe(true);
  const other = new Lab();
  const tank = other.tank();
  const pipe = other.pipe(other.drill().ports[0]!, other.node(), 20);
  other.pipe(other.tee(pipe, 10), tank.ports[0]!, 6);
  other.play(30);
  expect(other.spilled).toEqual([]);
  expect(count(tank)).toBeGreaterThan(9);
});

test("laying another pipe doesn't change where things were going", () => {
  const lab = new Lab();
  const tank = lab.tank(1, 4);
  const main = lab.pipe(lab.drill(0.6).ports[0]!, tank.ports[0]!, 30);
  lab.play(4);
  for (const s of [6, 12, 18]) {
    lab.pipe(lab.tee(main, s), lab.tank(1, 0).ports[0]!);
    lab.play(0.5);
  }
  lab.play(20);
  expect(count(tank)).toBe(4);
});

test("a crowded ring of pipes keeps moving", () => {
  const lab = new Lab();
  const corners = Array.from({ length: 4 }, () => lab.node());
  const sides: Run[] = corners.map((corner, i) => lab.pipe(corner, corners[(i + 1) % 4]!, 8));
  const tanks = sides.map((side) => {
    const tank = lab.tank();
    lab.pipe(lab.tee(side, 6), tank.ports[0]!, 6);
    for (const s of [2, 4]) lab.pipe(lab.drill(0.4).ports[0]!, lab.tee(side, s), 5);
    return tank;
  });
  lab.play(60);
  const before = tanks.map((tank) => count(tank));
  lab.play(20);
  tanks.forEach((tank, i) => expect(count(tank) - before[i]!).toBeGreaterThan(20));
});
