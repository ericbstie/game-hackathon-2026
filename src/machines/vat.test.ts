import { expect, test } from "bun:test";
import { MIXER_ROOM } from "../balance";
import { FULL, TAKES } from "./machine";
import type { Resource, Some } from "../resources";
import { Vat } from "./vat";

const fill = (counts: Some, ...out: Resource[]) => {
  const vat = new Vat(new Set(out));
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
});

test("two ore become one dense ore, once there is no magma to mix with", () => {
  const vat = fill({ ore: 6, magma: 1 });
  expect(run(vat, 10)).toEqual(["obsidian", "dense", "dense"]);
  expect(vat.counts).toMatchObject({ ore: 1, dense: 2 });
  expect(vat.missing).toEqual(["ore"]);
});

test("makes only what may leave", () => {
  const vat = fill({ ore: 5 }, "obsidian");
  expect(run(vat, 10)).toEqual([]);
  expect(vat.missing).toEqual(["magma"]);
  expect(run(fill({ ore: 2, magma: 2 }, "dense"), 10)).toEqual(["dense"]);
});

test("has room for so much of each half, less what is on its way", () => {
  const vat = fill({ ore: 9, coil: MIXER_ROOM / 2 });
  expect(vat.roomFor("ore", [])).toBe(MIXER_ROOM / 2 - 9);
  expect(vat.roomFor("magma", [])).toBe(MIXER_ROOM / 2 - 9);
  expect(vat.roomFor("magma", ["ore", "magma"])).toBe(MIXER_ROOM / 2 - 11);
  expect(fill({ dense: MIXER_ROOM + 1 }).roomFor("ore", [])).toBe(0);
});

test("never fills up with one half, so the other can still come in", () => {
  const vat = fill({ ore: MIXER_ROOM / 2 });
  expect(vat.wants("ore", [])).toBe(FULL);
  expect(vat.wants("magma", [])).toBe(TAKES);
  expect(fill({ ore: MIXER_ROOM / 2 - 1 }).wants("ore", ["ore"])).toBe(FULL);
  expect(fill({ obsidian: MIXER_ROOM }).wants("magma", [])).toBe(FULL);
});

test("sends out what the filter asks for, and otherwise the bottom first and only what it can't mix", () => {
  const counts = { ore: 5, magma: 1, obsidian: 2 };
  expect(fill(counts, "obsidian").offers()).toEqual(["obsidian"]);
  expect(fill(counts, "magma").offers()).toEqual(["magma"]);
  expect(fill({ ...counts, cube: 1 }).offers()).toEqual(["cube"]);
  const making = fill({ ore: 2, magma: 5 });
  run(making, 10);
  expect(making.offers()).toEqual(["obsidian"]);
});

test("four dense ore and two lightning charges become one energy cube", () => {
  const vat = fill({ dense: 9, charge: 5 });
  expect(run(vat, 30)).toEqual(["cube", "cube"]);
  expect(vat.counts).toMatchObject({ dense: 1, charge: 1, cube: 2 });
  expect(vat.offers()).toEqual(["cube"]);
  expect(vat.missing).toEqual(["dense"]);
});

test("dense ore stays until the lightning charges come, but leaves where it is made", () => {
  const waiting = fill({ dense: 24 });
  expect(waiting.offers()).toEqual([]);
  expect(waiting.missing).toEqual(["charge", "obsidian"]);
  const making = fill({ ore: 9 });
  run(making, 3);
  expect(making.recipe?.makes).toBe("dense");
  expect(making.offers()).toEqual(["dense"]);
  run(making, 10);
  expect(making.offers()).toEqual(["dense"]);
  expect(making.missing).toEqual(["ore"]);
});

test("four dense ore and one obsidian become one obsidian coil", () => {
  const vat = fill({ dense: 9, obsidian: 2 });
  expect(vat.offers()).toEqual([]);
  expect(run(vat, 30)).toEqual(["coil", "coil"]);
  expect(vat.offers()).toEqual(["coil"]);
  const making = fill({ ore: 9, magma: 9 });
  run(making, 5);
  expect(making.offers()).toEqual(["obsidian"]);
});
