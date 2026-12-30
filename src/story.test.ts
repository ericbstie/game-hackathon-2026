import { expect, test } from "bun:test";
import { Bag } from "./bag";
import type { Buildings } from "./building/buildings";
import { STRUCTURES } from "./building/structures";
import { Story } from "./story";
import type { Planet } from "./world/planet";

const on = (...kinds: string[]) => ({ spots: kinds.map((kind) => ({ kind })) }) as unknown as Planet;
const marble = on("outcrop");
const having = (...ids: string[]) =>
  ({ all: ids.map((id) => ({ structure: STRUCTURES.find((structure) => structure.id === id) })) }) as Buildings;
const setUp = () => new Story(STRUCTURES.map(({ id }) => id));

test("starts with what the first world needs", () => {
  const story = setUp();
  story.update(new Bag(), having("drill", "mixer"), marble);
  expect([...story.offers].sort()).toEqual(["drill", "mixer", "teleporter"]);
});

test("offers the magma extractor after the second drill, or as soon as you stand on a planet with a volcano", () => {
  const settled = setUp();
  settled.update(new Bag(), having("drill", "drill"), marble);
  expect([...settled.fresh]).toEqual(["extractor"]);
  const explorer = setUp();
  explorer.update(new Bag(), having(), on("volcano"));
  expect(explorer.offers.has("extractor")).toBe(true);
});

test("offers the filter once you have obsidian, then one thing after the other, and keeps offering them", () => {
  const story = setUp();
  const bag = new Bag();
  bag.add({ obsidian: 1 }, null);
  story.update(bag, having(), marble);
  expect([...story.fresh]).toEqual(["filter"]);
  story.update(bag, having("filter"), marble);
  expect(story.offers.has("station")).toBe(true);
  expect(story.offers.has("solar")).toBe(false);
  story.update(bag, having(), marble);
  expect(story.offers.has("station")).toBe(true);
});
