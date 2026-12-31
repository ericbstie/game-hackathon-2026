import { expect, test } from "bun:test";
import { Bag } from "./bag";
import type { Buildings } from "./building/buildings";
import { STRUCTURES } from "./building/structures";
import { Story } from "./story";
import type { Planet } from "./world/planet";

const on = (...kinds: string[]) => ({ spots: kinds.map((kind) => ({ kind })) }) as unknown as Planet;
const [prism, cinder, tempest] = [on("outcrop"), on("outcrop", "volcano"), on("outcrop", "bolt")];
const having = (...ids: string[]) =>
  ({ all: ids.map((id) => ({ structure: STRUCTURES.find((structure) => structure.id === id) })) }) as Buildings;
const setUp = () =>
  new Story([...new Set([...STRUCTURES.map(({ id }) => id), "harvester" as const])], [prism, cinder, tempest]);

test("starts with what the first world needs", () => {
  const story = setUp();
  story.update(new Bag(), having("drill", "mixer"), prism);
  expect([...story.offers].sort()).toEqual(["drill", "mixer", "store", "teleporter"]);
});

test("offers the magma extractor after the second drill, or as soon as you stand on a planet with a volcano", () => {
  const settled = setUp();
  settled.update(new Bag(), having("drill", "drill"), prism);
  expect([...settled.fresh]).toEqual(["extractor"]);
  const explorer = setUp();
  explorer.update(new Bag(), having(), cinder);
  expect(explorer.offers.has("extractor")).toBe(true);
});

test("offers the obsidian drill once obsidian is made", () => {
  const story = setUp();
  const mixer = { sieves: {}, counts: { obsidian: 1 } };
  story.update(new Bag(), { all: [{ structure: {}, machine: mixer }] } as unknown as Buildings, prism);
  expect([...story.fresh]).toEqual(["fastdrill"]);
});

test("offers what Tempest needs there, then the filter with the first energy cube, then the electric drill, then the solar station", () => {
  const story = setUp();
  const bag = new Bag();
  const filter = { structure: { id: "filter" }, machine: { eaten: 0 } };
  const buildings = { all: [filter] } as unknown as Buildings;
  story.update(bag, having(), tempest);
  expect([...story.fresh].sort()).toEqual(["harvester", "station"]);
  bag.add({ cube: 1 }, null);
  story.update(bag, buildings, prism);
  expect(story.offers.has("filter")).toBe(true);
  expect(story.offers.has("electricdrill")).toBe(false);
  filter.machine.eaten = 1;
  story.update(bag, buildings, prism);
  expect(story.offers.has("electricdrill")).toBe(true);
  expect(story.offers.has("solar")).toBe(false);
  story.update(bag, having("electricdrill"), prism);
  expect(story.offers.has("solar")).toBe(true);
});

test("sends you to one place at a time, each once you can do something there", () => {
  const story = setUp();
  const bag = new Bag();
  const mixer = { structure: { id: "mixer" }, machine: { eaten: 0 } };
  const all: unknown[] = [mixer];
  const nextOn = (planet?: Planet) => {
    story.update(bag, { all } as Buildings, planet);
    return story.next;
  };
  expect(nextOn(prism)).toBeNull();
  mixer.machine.eaten = 2;
  expect(nextOn(prism)).toBe(cinder);
  expect(nextOn(cinder)).toBeNull();
  bag.add({ coil: 1 }, null);
  expect(nextOn()).toBe(tempest);
  expect(nextOn(tempest)).toBeNull();
  all.push({ structure: { id: "electricdrill" } });
  expect(nextOn()).toBe("sun");
  all.push({ structure: { id: "solar" } });
  expect(nextOn()).toBeNull();
});
