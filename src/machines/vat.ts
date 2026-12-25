// What is in a mixing chamber, and what becomes of it.
import { noCounts, passes, recipeFor, RECIPES, type Resource, RESOURCES, sum } from "../resources";
import { FULL, TAKES } from "./machine";

export const ROOM = 12;
/** the most it takes of something that it can mix, so that there is always room for the other half */
const HALF = ROOM / 2;
/** how many of those stay behind to be mixed, unless you ask for exactly that */
const KEEP = 3;
/** seconds to make one */
const TIME = 1.2;
const isIngredient = (resource: Resource) => RECIPES.some(({ from }) => from.includes(resource));

export class Vat {
  readonly counts = noCounts();
  /** how far it is with the next one, from 0 to 1 */
  progress = 0;

  get total() {
    return sum(this.counts);
  }
  wants(resource: Resource, coming: Resource[]) {
    const same = this.counts[resource] + coming.filter((other) => other === resource).length;
    const most = isIngredient(resource) ? HALF : ROOM;
    return this.total + coming.length < ROOM && same < most ? TAKES : FULL;
  }
  /** What could leave, from the bottom up. */
  offers(out: Set<Resource>) {
    return RESOURCES.filter((resource) => {
      const kept = isIngredient(resource) && !out.has(resource) ? KEEP : 0;
      return passes(out, resource) && this.counts[resource] > kept;
    });
  }
  /** Returns what it has just made, if it has. */
  mix(dt: number) {
    const recipe = recipeFor(this.counts);
    this.progress = recipe ? this.progress + dt / TIME : 0;
    if (!recipe || this.progress < 1) return;
    this.progress = 0;
    for (const resource of recipe.from) this.counts[resource]--;
    this.counts[recipe.makes]++;
    return recipe.makes;
  }
  /** The other half of what is waiting to be mixed. */
  get missing() {
    for (const { from } of RECIPES) {
      const [there, missing] = [from.filter((r) => this.counts[r]), from.filter((r) => !this.counts[r])];
      if (there.length && missing.length) return missing[0];
    }
    return undefined;
  }
}
