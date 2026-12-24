import { expect, test } from "bun:test";
import { blend, COLOURS, nameOf, pure, recipe } from "./resources";

test("a pure resource keeps its colour", () => {
  expect(pure("obsidian").css).toBe(COLOURS.obsidian);
  expect(pure("crystal").css).toBe(COLOURS.crystal);
  expect(pure("steam").css).toBe(COLOURS.steam);
});

test("equal parts get the colours that were picked for them", () => {
  expect(blend({ obsidian: 1, crystal: 1 }).css).toBe("#a5e074");
  expect(blend({ obsidian: 3, steam: 3 }).css).toBe("#ff5f9e");
  expect(blend({ obsidian: 2, crystal: 2, steam: 2 }).css).toBe("#ffd84a");
});

test("a trace of something doesn't count", () => {
  const { key, parts } = blend({ obsidian: 97, crystal: 3 });
  expect(key).toBe("obsidian");
  expect(parts.obsidian).toBe(1);
});

test("names and recipes", () => {
  expect(nameOf("steam")).toBe("Steam");
  expect(nameOf("obsidian+crystal")).toBe("Obsidian and crystal mix");
  expect(nameOf("obsidian+crystal+steam")).toBe("Mix of all three");
  expect(recipe({ obsidian: 0.4, crystal: 0.6 })).toBe("60% crystal, 40% obsidian");
});
