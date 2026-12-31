// What travels through the pipes, in whole lumps. In a mixing chamber some of them become something new.
import * as THREE from "three";
import { COILING, CUBING, MIXING } from "./balance";

/** In the order they settle, from the bottom up. */
export const CSS = {
  obsidian: "#17111f",
  coil: "#5d2f86",
  cube: "#4fe07a",
  dense: "#3d95ff",
  magma: "#ff8436",
  charge: "#ffe14a",
  ore: "#cfeef5",
  steam: "#c9b8f0",
};
export type Resource = keyof typeof CSS;
/** The light that comes from them: for what glows, and for whatever has to stand out from something dark. */
export const SHINE: Record<Resource, string> = { ...CSS, obsidian: "#efbfe0", coil: "#b483ff" };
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

const NAMES: Partial<Record<Resource, string>> = {
  dense: "Dense ore",
  charge: "Lightning charge",
  cube: "Energy cube",
  coil: "Obsidian coil",
};
export const nameOf = (resource: Resource) => NAMES[resource] ?? resource[0]!.toUpperCase() + resource.slice(1);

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

/** What makes one of something else. */
export interface Recipe {
  from: Some;
  makes: Resource;
  /** seconds it takes */
  every: number;
}
/** The first ones go first. */
export const RECIPES: Recipe[] = [
  { from: { dense: 4, charge: 2 }, makes: "cube", every: CUBING },
  { from: { dense: 4, obsidian: 1 }, makes: "coil", every: COILING },
  { from: { ore: 1, magma: 1 }, makes: "obsidian", every: MIXING },
  { from: { ore: 2 }, makes: "dense", every: MIXING },
];
/** What a recipe still needs. */
export const missingFor = ({ from }: Recipe, counts: Counts) => shortOf(counts, from);

/** The filter of an entry: what may pass. Nothing chosen means that everything may. */
export type Sieve = Set<Resource>;
export const passes = (sieve: Sieve | undefined, resource: Resource) => !sieve?.size || sieve.has(resource);
