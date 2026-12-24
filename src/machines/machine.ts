import type * as THREE from "three";
import type { Stuff } from "../resources";

/** How much a machine wants something. */
export const ASKS = 2;
export const TAKES = 1;
/** only when there is nowhere else to go */
export const IF_NEEDED = 0;
export const FULL = -1;

/** What works inside a building. */
export interface Machine {
  /** how many lumps have ever come in */
  eaten: number;
  /** `coming` is how many are on their way to it */
  wants(coming: number): number;
  /** Something came in at one of its inputs, counted from 0. */
  take(stuff: Stuff, input: number): void;
  update(dt: number, eye: THREE.Vector3): void;
  /** Someone landed close by. */
  shake?(strength: number): void;
  /** Cleans up when the building is removed. */
  remove?(): void;
  /** what it is doing, in a few words */
  words?: string;
}

/** Where resources come from. */
export interface Source {
  ready: boolean;
  /** seconds between two lumps */
  every: number;
  draw(): Stuff;
}
