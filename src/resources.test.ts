import { expect, test } from "bun:test";
import { nameOf, noCounts, passes, recipeFor, type Sieve } from "./resources";

test("ore and magma make obsidian, and nothing else makes anything", () => {
  expect(recipeFor({ ...noCounts(), ore: 2, magma: 1 })?.makes).toBe("obsidian");
  expect(recipeFor({ ...noCounts(), ore: 5, obsidian: 3 })).toBeUndefined();
  expect(recipeFor(noCounts())).toBeUndefined();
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
});
