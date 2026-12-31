import { expect, test } from "bun:test";
import { Lab } from "./lab";
import { wayTo } from "./network";

test("takes the shorter of two ways to the same place", () => {
  const lab = new Lab();
  const drill = lab.drill();
  const [entry] = lab.tank().ports;
  const main = lab.pipe(drill.ports[0]!, entry!, 30);
  const short = lab.pipe(drill.ports[1]!, lab.tee(main, 25), 12);
  const hub = lab.network.hubs.get(drill.building)!;
  expect(hub.goals.get(entry!)?.node).toBe(drill.ports[1]);
  expect(drill.ports[1]!.goals.get(entry!)?.run).toBe(short);
  expect(wayTo(drill.ports[1]!, entry!).metres).toBe(17);
});

test("things go on through a drill, but not through a machine with its own way out", () => {
  for (const isClosed of [false, true]) {
    const lab = new Lab();
    const [first, second] = [lab.drill(), isClosed ? lab.mixer() : lab.drill()];
    const [entry] = lab.tank().ports;
    lab.pipe(first.ports[0]!, second.ports[0]!);
    lab.pipe(second.ports[1]!, entry!);
    expect(lab.network.hubs.get(first.building)!.goals.has(entry!)).toBe(!isClosed);
  }
});

test("knows the way to every open end, also past a branch", () => {
  const lab = new Lab();
  const drill = lab.drill();
  const [start] = drill.ports;
  const [far, near] = [lab.node(), lab.node()];
  const main = lab.pipe(start!, far, 20);
  const tee = lab.tee(main, 10);
  const branch = lab.pipe(tee, near, 4);
  expect(start!.goals.get(near)).toMatchObject({ run: main, from: 0, to: 10, node: tee });
  expect(tee.goals.get(near)?.run).toBe(branch);
  expect(tee.goals.get(far)?.run).toBe(main);
});
