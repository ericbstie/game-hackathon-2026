import { expect, test } from "bun:test";
import { missingFor, nameOf, noCounts, passes, type Recipe, RECIPES, shortOf, type Sieve } from "./resources";

test("what a recipe still needs, also when it needs more of the same", () => {
  const [cube, , obsidian, dense] = RECIPES as [Recipe, Recipe, Recipe, Recipe];
  expect(missingFor(obsidian, { ...noCounts(), ore: 2, magma: 1 })).toEqual({});
  expect(missingFor(obsidian, noCounts())).toEqual({ ore: 1, magma: 1 });
  expect(missingFor(dense, { ...noCounts(), ore: 1 })).toEqual({ ore: 1 });
  expect(missingFor(cube, { ...noCounts(), dense: 1, charge: 2 })).toEqual({ dense: 3 });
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
  expect(nameOf("charge")).toBe("Lightning charge");
});
