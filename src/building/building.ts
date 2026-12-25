import type * as THREE from "three";
import type { Machine } from "../machines/machine";
import type { Hull } from "../world/hitbox";
import type { Place, Solid, Spot } from "../world/planet";
import type { Structure } from "./structures";

/** Something that has been built. */
export interface Building {
  structure: Structure;
  place: Place;
  /** the special place it stands on, when it doesn't stand in the open */
  spot?: Spot;
  model: THREE.Object3D;
  builtAt: number;
  solids: Solid[];
  /** what you bump into when it is in space */
  hull?: Hull;
  machine?: Machine;
}
