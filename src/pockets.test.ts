import { expect, test } from "bun:test";
import { Pockets, STACK } from "./pockets";

test("stacks one kind per slot, and is full when every slot is", () => {
  const pockets = new Pockets();
  expect(pockets.put("ore")).toBe(true);
  expect(pockets.put("magma")).toBe(true);
  expect(pockets.put("ore")).toBe(true);
  expect(pockets.slots).toEqual([{ resource: "ore", count: 2 }, { resource: "magma", count: 1 }, null]);
  for (let i = 0; i < 2 * STACK - 2; i++) expect(pockets.put("ore")).toBe(true);
  expect(pockets.put("ore")).toBe(false);
  expect(pockets.put("obsidian")).toBe(false);
  expect(pockets.put("magma")).toBe(true);
});

test("a slot is empty again after the last one", () => {
  const pockets = new Pockets();
  pockets.put("ore");
  expect(pockets.take(0)).toBe(true);
  expect(pockets.slots[0]).toBeNull();
  expect(pockets.take(0)).toBe(false);
});
