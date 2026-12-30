import type * as THREE from "three";
import type { Counts, Recipe, Resource, Sieve } from "../resources";

/** How much a machine wants something. */
export const TAKES = 1;
/** only when there is nowhere else to go */
export const IF_NEEDED = 0;
export const FULL = -1;

/** What works inside a building. */
export interface Machine {
  /** how many lumps have ever come in */
  eaten: number;
  /** `coming` is what is on its way to it */
  wants(resource: Resource, coming: Resource[]): number;
  /** Something came in at one of its inputs, counted from 0. */
  take(resource: Resource, input: number): void;
  update(dt: number, eye: THREE.Vector3): void;
  /** Someone landed close by. */
  shake?(strength: number): void;
  /** Cleans up when the building is removed. */
  remove?(): void;
  /** what it is doing, in a few words */
  words?: string;
  /** what may come in and what may go out, when you can choose that */
  sieves?: { in: Sieve; out: Sieve };
}
/** One that keeps things, which you can open to see what is in it. */
export interface Tank extends Machine, Source {
  sieves: { in: Sieve; out: Sieve };
  counts: Counts;
  /** what is not in there yet, but on its way inside the machine */
  arriving?: Resource[];
  /** how many lumps it holds */
  space: number;
  isOpen: boolean;
  /** How much more of something you can put in by hand. `coming` is what is on its way to it. */
  roomFor(resource: Resource, coming: Resource[]): number;
  /** You put some in by hand, or took it out when it is less than nothing. */
  handle(resource: Resource, by: number): void;
  /** for one that mixes: what it is making of what is in it, and how far it is with one, from 0 to 1 */
  making?: Recipe;
  progress?: number;
}
export const isTank = (machine?: Machine): machine is Tank => !!machine?.sieves;

/** Where resources come from. */
export interface Source {
  /** what it could send now, the first choice first */
  offers(): Resource[];
  /** seconds between two lumps */
  every: number;
  /** Takes one of those out. */
  draw(resource: Resource): void;
}
