// What you have to build with. There is no limit to it.
import type * as THREE from "three";
import { entriesOf, noCounts, type Resource, shortOf, type Some } from "./resources";

const START: Some = { dense: 20 };

/** Where something comes from or goes to: a place in the world, something on the screen, or nowhere when it is teleported. */
export type Where = THREE.Vector3 | DOMRect | null;

export class Bag {
  readonly counts = { ...noCounts(), ...START };
  onChange = (_resource: Resource, _by: number, _where: Where) => {};

  add(some: Some, where: Where) {
    this.change(some, 1, where);
  }
  /** Returns whether there was enough, and takes nothing when there wasn't. */
  pay(cost: Some, where: Where) {
    if (entriesOf(shortOf(this.counts, cost)).length) return false;
    this.change(cost, -1, where);
    return true;
  }
  private change(some: Some, way: 1 | -1, where: Where) {
    for (const [resource, count] of entriesOf(some)) {
      this.counts[resource] += way * count;
      this.onChange(resource, way * count, where);
    }
  }
}
