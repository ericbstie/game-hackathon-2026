import { expect, test } from "bun:test";
import { FULL, TAKES } from "./machine";
import { ROOM, Vat } from "./vat";

const fill = (counts: Partial<Vat["counts"]>) => {
  const vat = new Vat();
  Object.assign(vat.counts, counts);
  return vat;
};
const run = (vat: Vat, seconds: number) => {
  const made = [];
  for (let t = 0; t < seconds; t += 0.05) made.push(vat.mix(0.05) ?? []);
  return made.flat();
};

test("one ore and one magma become one obsidian", () => {
  const vat = fill({ ore: 3, magma: 2 });
  expect(run(vat, 10)).toEqual(["obsidian", "obsidian"]);
  expect(vat.counts).toMatchObject({ ore: 1, magma: 0, obsidian: 2 });
  expect(vat.missing).toBe("magma");
});

test("never fills up with one half, so the other can still come in", () => {
  const vat = fill({ ore: ROOM / 2 });
  expect(vat.wants("ore", [])).toBe(FULL);
  expect(vat.wants("magma", [])).toBe(TAKES);
  expect(fill({ ore: ROOM / 2 - 1 }).wants("ore", ["ore"])).toBe(FULL);
  expect(fill({ obsidian: ROOM }).wants("magma", [])).toBe(FULL);
});

test("sends out what the filter asks for, and otherwise the bottom first and only what it can spare", () => {
  const vat = fill({ ore: 5, magma: 1, obsidian: 2 });
  expect(vat.offers(new Set())).toEqual(["obsidian", "ore"]);
  expect(vat.offers(new Set(["obsidian"]))).toEqual(["obsidian"]);
  expect(vat.offers(new Set(["magma"]))).toEqual(["magma"]);
});
