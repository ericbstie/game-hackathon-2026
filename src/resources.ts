// What travels through the pipes, in whole lumps. In a mixing chamber two of them can become something new.
import * as THREE from "three";

/** In the order they settle, from the bottom up. */
export const CSS = { obsidian: "#6238c4", magma: "#ff8436", ore: "#35ded4", steam: "#c9b8f0" };
export type Resource = keyof typeof CSS;
export const RESOURCES = Object.keys(CSS) as Resource[];
export const COLOURS = Object.fromEntries(
  RESOURCES.map((resource) => [resource, new THREE.Color(CSS[resource])]),
) as Record<Resource, THREE.Color>;
export type Counts = Record<Resource, number>;
export const noCounts = () => Object.fromEntries(RESOURCES.map((resource) => [resource, 0])) as Counts;
export const sum = (counts: Counts) => RESOURCES.reduce((total, resource) => total + counts[resource], 0);

export const nameOf = (resource: Resource) => resource[0]!.toUpperCase() + resource.slice(1);

/** One of each makes one of something else. */
export interface Recipe {
  from: [Resource, Resource];
  makes: Resource;
}
export const RECIPES: Recipe[] = [{ from: ["ore", "magma"], makes: "obsidian" }];
/** What can be made of what is there. */
export const recipeFor = (counts: Counts) =>
  RECIPES.find(({ from }) => from.every((resource) => counts[resource] >= 1));

/** The filter of an entry: what may pass. Nothing chosen means that everything may. */
export type Sieve = Set<Resource>;
export const passes = (sieve: Sieve | undefined, resource: Resource) => !sieve?.size || sieve.has(resource);
