import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { Bag } from "./bag";
import { STRUCTURES } from "./building/structures";

const at = new Vector3();
const costOf = (id: string) => STRUCTURES.find((structure) => structure.id === id)!.cost;

test("what you start with buys a mixing chamber and two drills", () => {
  const bag = new Bag();
  for (const id of ["mixer", "drill", "drill"]) expect(bag.pay(costOf(id), at)).toBe(true);
  expect(bag.counts).toMatchObject(costOf("teleporter"));
  expect(bag.pay(costOf("drill"), at)).toBe(false);
  expect(bag.counts).toMatchObject(costOf("teleporter"));
});

test("tells what came and went", () => {
  const bag = new Bag();
  const seen: [string, number][] = [];
  bag.onChange = (resource, by) => seen.push([resource, by]);
  bag.pay({ dense: 2 }, at);
  bag.pay({ dense: 200 }, at);
  bag.add({ dense: 2, ore: 3 }, at);
  expect(seen).toEqual([
    ["dense", -2],
    ["dense", 2],
    ["ore", 3],
  ]);
});
