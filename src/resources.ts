// What travels through the pipes: the resources, and whatever blend of them comes out of a mixing chamber.
// There are no recipes. A blend remembers how much of each resource is in it, and that decides its colour and its name.
import * as THREE from "three";
import { clamp } from "./math";

export const COLOURS = { obsidian: "#ff8436", crystal: "#35ded4", steam: "#a184ff" };
export type Resource = keyof typeof COLOURS;
export const RESOURCES = Object.keys(COLOURS) as Resource[];
export const PURE = RESOURCES.map((r) => new THREE.Color(COLOURS[r]));
export type Amounts = Partial<Record<Resource, number>>;

// two in equal parts, and all three: picked by hand so that a mix never turns to mud
const PAIRS = [
  { a: 0, b: 1, colour: "#a5e074" },
  { a: 0, b: 2, colour: "#ff5f9e" },
  { a: 1, b: 2, colour: "#588dff" },
].map(({ a, b, colour }) => {
  const halfway = new THREE.Color().addColors(PURE[a]!, PURE[b]!).multiplyScalar(0.5);
  return { a, b, pull: new THREE.Color(colour).multiplyScalar(2).sub(halfway) };
});
const ALL = "#ffd84a";
/** Less than this share of something doesn't count. */
const TRACE = 0.08;

/** The colour of these shares (which add up to 1), smooth everywhere in between. */
function mixColour(shares: number[], lift: number[]) {
  const colour = [0, 0, 0];
  const add = (c: THREE.Color, k: number) => c.toArray().forEach((v, i) => (colour[i]! += v * k));
  PURE.forEach((c, i) => add(c, shares[i]! ** 2));
  for (const { a, b, pull } of PAIRS) add(pull, 2 * shares[a]! * shares[b]!);
  const all = 27 * shares.reduce((x, y) => x * y);
  const [r, g, b] = colour.map((v, i) => clamp(v + lift[i]! * all, 0, 1));
  return new THREE.Color().setRGB(r!, g!, b!);
}
const third = mixColour([1 / 3, 1 / 3, 1 / 3], [0, 0, 0]).toArray();
const LIFT = new THREE.Color(ALL).toArray().map((v, i) => v - third[i]!);

export interface Stuff {
  /** the share of each resource in it; they add up to 1 */
  parts: Amounts;
  /** the same for everything with the same resources in it, whatever the shares */
  key: string;
  name: string;
  colour: THREE.Color;
  css: string;
}
export function blend(amounts: Amounts): Stuff {
  const sum = RESOURCES.reduce((total, r) => total + (amounts[r] ?? 0), 0);
  const kept = RESOURCES.map((r) => (amounts[r] ?? 0) / sum).map((share) => (share < TRACE ? 0 : share));
  const all = kept.reduce((a, b) => a + b);
  const shares = kept.map((share) => share / all);
  const parts: Amounts = {};
  RESOURCES.forEach((r, i) => {
    if (shares[i]) parts[r] = shares[i];
  });
  const key = Object.keys(parts).join("+");
  const colour = mixColour(shares, LIFT);
  return { parts, key, name: nameOf(key), colour, css: `#${colour.getHexString()}` };
}
export const pure = (resource: Resource) => blend({ [resource]: 1 });

export function nameOf(key: string) {
  const [first = "", second, third] = key.split("+");
  if (third) return "Mix of all three";
  const name = first[0]!.toUpperCase() + first.slice(1);
  return second ? `${name} and ${second} mix` : name;
}
/** "60% obsidian, 40% crystal" */
export const recipe = (parts: Amounts) =>
  Object.entries(parts)
    .sort((a, b) => b[1] - a[1])
    .map(([resource, share]) => `${Math.round(share * 20) * 5}% ${resource}`)
    .join(", ");
