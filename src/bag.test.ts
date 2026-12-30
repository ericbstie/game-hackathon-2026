import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { Bag } from "./bag";
import { STRUCTURES } from "./building/structures";

const at = new Vector3();
const costOf = (id: string) => STRUCTURES.find((structure) => structure.id === id)!.cost;

test("what you start with buys a mixing chamber and drills, until it is spent", () => {
  const bag = new Bag();
  for (const id of ["mixer", "drill", "drill", "drill", "drill"]) expect(bag.pay(costOf(id), at)).toBe(true);
  const left = bag.counts.dense;
  expect(bag.pay(costOf("mixer"), at)).toBe(false);
  expect(bag.counts.dense).toBe(left);
});

test("tells what came and went", () => {
  const bag = new Bag();
  const seen: [string, number][] = [];
  bag.onChange = (resource, by) => seen.push([resource, by]);
  bag.pay({ dense: 2 }, at);
  bag.pay({ dense: 2000 }, at);
  bag.add({ dense: 2, ore: 3 }, at);
  expect(seen).toEqual([
    ["dense", -2],
    ["dense", 2],
    ["ore", 3],
  ]);
});
