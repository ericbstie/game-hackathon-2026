// What is in a mixing chamber, and what becomes of it.
import { MIXER_ROOM, MIXING } from "../balance";
import { missingFor, noCounts, passes, RECIPES, type Resource, RESOURCES, type Sieve, sum } from "../resources";
import { FULL, TAKES } from "./machine";

/** the most it takes of something that it can mix, so that there is always room for the other half */
const HALF = MIXER_ROOM / 2;
/** how many of those stay behind when there is nothing to mix them with, unless you ask for exactly that */
const KEEP = 3;
export const isIngredient = (resource: Resource) => RECIPES.some(({ from }) => from.includes(resource));

export class Vat {
  readonly counts = noCounts();
  /** how far it is with the next one, from 0 to 1 */
  progress = 0;

  /** `out` is what may leave. It makes nothing else, or it would fill up with that. */
  constructor(private readonly out: Sieve = new Set()) {}

  private get recipes() {
    return RECIPES.filter(({ makes }) => passes(this.out, makes));
  }
  /** What it is making now. */
  get recipe() {
    return this.recipes.find((recipe) => !missingFor(recipe, this.counts).length);
  }
  get total() {
    return sum(this.counts);
  }
  /** How much more of something it takes. */
  roomFor(resource: Resource, coming: Resource[]) {
    const same = this.counts[resource] + coming.filter((other) => other === resource).length;
    const most = isIngredient(resource) ? HALF : MIXER_ROOM;
    return Math.max(0, Math.min(MIXER_ROOM - this.total - coming.length, most - same));
  }
  wants(resource: Resource, coming: Resource[]) {
    return this.roomFor(resource, coming) ? TAKES : FULL;
  }
  /** What could leave, from the bottom up. */
  offers() {
    const spare = this.recipe ? Infinity : KEEP;
    return RESOURCES.filter((resource) => {
      const kept = isIngredient(resource) && !this.out.has(resource) ? spare : 0;
      return passes(this.out, resource) && this.counts[resource] > kept;
    });
  }
  /** Returns what it has just made, if it has. */
  mix(dt: number) {
    const { recipe } = this;
    this.progress = recipe ? this.progress + dt / MIXING : 0;
    if (!recipe || this.progress < 1) return;
    this.progress = 0;
    for (const resource of recipe.from) this.counts[resource]--;
    this.counts[recipe.makes]++;
    return recipe.makes;
  }
  /** The other half of what is waiting to be mixed. */
  get missing() {
    // the last recipe first, because its other half is more of the same
    return this.recipes
      .toReversed()
      .map((recipe) => missingFor(recipe, this.counts))
      .find(({ length }) => length === 1)?.[0];
  }
}
