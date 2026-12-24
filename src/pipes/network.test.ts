import { expect, test } from "bun:test";
import type { Building } from "../building/building";
import { Network, type Node, type Run, SPILL } from "./network";

const makeNode = (network: Network, parts: Partial<Node> = {}) => {
  const node = { kind: "port", links: [], goals: new Map(), pulse: 0, ...parts } as unknown as Node;
  network.nodes.add(node);
  return node;
};
const makePipe = (network: Network, a: Node, b: Node, length: number) => {
  const run = {
    a,
    b,
    line: { length },
    stops: [
      { node: a, s: 0 },
      { node: b, s: length },
    ],
  } as unknown as Run;
  a.links.push(run);
  b.links.push(run);
  network.runs.add(run);
  return run;
};
const makeBuilding = () => ({}) as Building;
const makeHub = (network: Network, building: Building, ports: Node[], closed = false) => {
  const source = { ready: true, every: 1, draw: () => null as never };
  const hub = { building, ports, closed, goals: new Map(), source, leftAt: 0, wait: 0 };
  for (const port of ports) port.hub = hub;
  network.hubs.set(building, hub);
  return hub;
};

test("takes the shorter of two pipes to the same place", () => {
  const network = new Network();
  const drill = makeBuilding();
  const filter = makeBuilding();
  const outputs = [makeNode(network, { building: drill }), makeNode(network, { building: drill })];
  const hub = makeHub(network, drill, outputs);
  makePipe(network, outputs[0]!, makeNode(network, { building: filter, role: "in" }), 30);
  const short = makePipe(network, outputs[1]!, makeNode(network, { building: filter, role: "in" }), 12);
  network.reroute();
  expect(hub.goals.get(filter)?.node).toBe(outputs[1]);
  expect(outputs[1]!.goals.get(filter)?.run).toBe(short);
});

test("machines pass on what comes in, but a mixing chamber doesn't", () => {
  for (const closed of [false, true]) {
    const network = new Network();
    const [first, second, filter] = [makeBuilding(), makeBuilding(), makeBuilding()];
    const start = makeNode(network, { building: first });
    const hub = makeHub(network, first, [start]);
    const entry = makeNode(network, { building: second });
    const exit = makeNode(network, { building: second });
    makeHub(network, second, [entry, exit], closed);
    makePipe(network, start, entry, 10);
    makePipe(network, exit, makeNode(network, { building: filter, role: "in" }), 10);
    network.reroute();
    expect(hub.goals.has(filter)).toBe(!closed);
  }
});

test("runs out of an open end, also past a branch", () => {
  const network = new Network();
  const drill = makeBuilding();
  const start = makeNode(network, { building: drill });
  const hub = makeHub(network, drill, [start]);
  const main = makePipe(network, start, makeNode(network, { kind: "end" }), 20);
  const tee = makeNode(network, { kind: "tee" });
  tee.links.push(main);
  main.stops.splice(1, 0, { node: tee, s: 10 });
  const branch = makePipe(network, tee, makeNode(network, { kind: "end" }), 4);
  network.reroute();
  expect(hub.goals.has(SPILL)).toBe(true);
  expect(start.goals.get(SPILL)).toMatchObject({ run: main, from: 0, to: 10, node: tee });
  expect(tee.goals.get(SPILL)?.run).toBe(branch);
});
