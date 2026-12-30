// What travels through the pipes, in whole lumps. In a mixing chamber two of them can become something new.
import * as THREE from "three";

/** In the order they settle, from the bottom up. */
export const CSS = { obsidian: "#17111f", dense: "#3d95ff", magma: "#ff8436", ore: "#cfeef5", steam: "#c9b8f0" };
export type Resource = keyof typeof CSS;
/** The light that comes from them: for what glows, and for whatever has to stand out from something dark. */
export const SHINE: Record<Resource, string> = { ...CSS, obsidian: "#efbfe0" };
export const RESOURCES = Object.keys(CSS) as Resource[];
const coloursOf = (css: Record<Resource, string>) =>
  Object.fromEntries(RESOURCES.map((resource) => [resource, new THREE.Color(css[resource])])) as Record<
    Resource,
    THREE.Color
  >;
export const COLOURS = coloursOf(CSS);
export const LIGHTS = coloursOf(SHINE);
export type Counts = Record<Resource, number>;
export const noCounts = () => Object.fromEntries(RESOURCES.map((resource) => [resource, 0])) as Counts;
export const sum = (counts: Counts) => RESOURCES.reduce((total, resource) => total + counts[resource], 0);

export const nameOf = (resource: Resource) =>
  resource === "dense" ? "Dense ore" : resource[0]!.toUpperCase() + resource.slice(1);

/** Some of a few resources, such as a price. */
export type Some = Partial<Counts>;
export const entriesOf = (some: Some) =>
  RESOURCES.flatMap((resource) => (some[resource] ? [[resource, some[resource]] as const] : []));
/** Below nothing for what there is more of in `back`. */
export const minus = (some: Some, back: Some): Some =>
  Object.fromEntries(RESOURCES.map((resource) => [resource, (some[resource] ?? 0) - (back[resource] ?? 0)]));
/** What is still missing from `counts` to have all of `some`. */
export const shortOf = (counts: Counts, some: Some): Some =>
  Object.fromEntries(
    entriesOf(some)
      .map(([resource, count]) => [resource, count - counts[resource]] as const)
      .filter(([, short]) => short > 0),
  );

/** Two lumps make one of something else. */
export interface Recipe {
  from: [Resource, Resource];
  makes: Resource;
}
/** The first ones go first. */
export const RECIPES: Recipe[] = [
  { from: ["ore", "magma"], makes: "obsidian" },
  { from: ["ore", "ore"], makes: "dense" },
];
/** What a recipe still needs, one entry for each lump. */
export const missingFor = ({ from: [a, b] }: Recipe, counts: Counts) =>
  [a, b].filter((resource, i) => counts[resource] < (i && a === b ? 2 : 1));

/** The filter of an entry: what may pass. Nothing chosen means that everything may. */
export type Sieve = Set<Resource>;
export const passes = (sieve: Sieve | undefined, resource: Resource) => !sieve?.size || sieve.has(resource);
