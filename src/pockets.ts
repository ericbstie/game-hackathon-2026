// What you carry: three slots, each with a stack of one resource.
import type { Resource } from "./resources";

const SLOTS = 3;
/** how much of one resource fits in a slot */
export const STACK = 20;

export interface Pocket {
  resource: Resource;
  count: number;
}

export class Pockets {
  readonly slots = Array<Pocket | null>(SLOTS).fill(null);

  /** Puts one with the others of its kind, or in the first empty slot. Returns whether there was room. */
  put(resource: Resource) {
    const same = this.slots.find((slot) => slot?.resource === resource && slot.count < STACK);
    if (same) same.count++;
    else {
      const empty = this.slots.indexOf(null);
      if (empty < 0) return false;
      this.slots[empty] = { resource, count: 1 };
    }
    return true;
  }
  /** Takes one out of a slot. Returns whether there was one. */
  take(index: number) {
    const slot = this.slots[index];
    if (!slot) return false;
    if (!--slot.count) this.slots[index] = null;
    return true;
  }
}
