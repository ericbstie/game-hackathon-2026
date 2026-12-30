import { expect, test } from "bun:test";
import { missingFor, nameOf, noCounts, passes, type Recipe, RECIPES, shortOf, type Sieve } from "./resources";

test("what a recipe still needs, also when it needs two of the same", () => {
  const [obsidian, dense] = RECIPES as [Recipe, Recipe];
  expect(missingFor(obsidian, { ...noCounts(), ore: 2, magma: 1 })).toEqual([]);
  expect(missingFor(obsidian, noCounts())).toEqual(["ore", "magma"]);
  expect(missingFor(dense, noCounts())).toEqual(["ore", "ore"]);
  expect(missingFor(dense, { ...noCounts(), ore: 1 })).toEqual(["ore"]);
  expect(missingFor(dense, { ...noCounts(), ore: 2 })).toEqual([]);
});

test("what is short of a price", () => {
  expect(shortOf({ ...noCounts(), dense: 3 }, { dense: 15 })).toEqual({ dense: 12 });
  expect(shortOf({ ...noCounts(), dense: 15 }, { dense: 15 })).toEqual({});
  expect(shortOf(noCounts(), {})).toEqual({});
});

test("a filter lets through what is chosen, or everything when nothing is", () => {
  const sieve: Sieve = new Set();
  expect(passes(sieve, "ore")).toBe(true);
  sieve.add("obsidian");
  expect(passes(sieve, "ore")).toBe(false);
  expect(passes(sieve, "obsidian")).toBe(true);
  expect(passes(undefined, "ore")).toBe(true);
});

test("names", () => {
  expect(nameOf("obsidian")).toBe("Obsidian");
  expect(nameOf("dense")).toBe("Dense ore");
});
