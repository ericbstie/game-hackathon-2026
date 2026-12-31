// What is in a mixing chamber, and what becomes of it.
import { MIXER_ROOM } from "../balance";
import {
  entriesOf,
  missingFor,
  noCounts,
  passes,
  type Recipe,
  RECIPES,
  type Resource,
  RESOURCES,
  type Sieve,
  sum,
} from "../resources";
import { FULL, TAKES } from "./machine";

/** the most it takes of something that it can mix, so that there is always room for the other half */
const HALF = MIXER_ROOM / 2;
export const isIngredient = (resource: Resource) => RECIPES.some(({ from }) => from[resource]);

export class Vat {
  readonly counts = noCounts();
  /** how far it is with the next one, from 0 to 1 */
  progress = 0;
  /** all that it has ever made */
  private readonly made = new Set<Resource>();

  /** `out` is what may leave. It makes nothing else, or it would fill up with that. */
  constructor(private readonly out: Sieve = new Set()) {}

  private get recipes() {
    return RECIPES.filter(({ makes }) => passes(this.out, makes));
  }
  /** What it is making now. */
  get recipe() {
    return this.recipes.find((recipe) => !entriesOf(missingFor(recipe, this.counts)).length);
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
  /** Whether it has to stay, to be mixed: always when it came in from outside, unless you ask for exactly that. */
  private isKept(resource: Resource) {
    if (this.out.has(resource)) return false;
    const uses = this.recipes.filter(({ from }) => from[resource]);
    const isUseful = ({ from }: Recipe) =>
      entriesOf(from).every(([other]) => other === resource || this.counts[other] > 0);
    return this.made.has(resource) ? uses.some(isUseful) : uses.length > 0;
  }
  /** What could leave, from the bottom up. */
  offers() {
    return RESOURCES.filter(
      (resource) => this.counts[resource] && passes(this.out, resource) && !this.isKept(resource),
    );
  }
  /** Returns what it has just made, if it has. */
  mix(dt: number) {
    const { recipe } = this;
    this.progress = recipe ? this.progress + dt / recipe.every : 0;
    if (!recipe || this.progress < 1) return;
    this.progress = 0;
    for (const [resource, count] of entriesOf(recipe.from)) this.counts[resource] -= count;
    this.counts[recipe.makes]++;
    this.made.add(recipe.makes);
    return recipe.makes;
  }
  /** What it waits for to mix what came in: one thing for each recipe that is as good as complete. */
  get missing() {
    const short = this.recipes
      .filter(({ from }) => entriesOf(from).some(([resource]) => this.counts[resource] && !this.made.has(resource)))
      .map((recipe) => entriesOf(missingFor(recipe, this.counts)).map(([resource]) => resource))
      .map((needs) => ({ needs, absent: needs.filter((resource) => !this.counts[resource]) }));
    const least = Math.min(...short.map(({ absent }) => absent.length));
    const closest = short.filter(({ absent }) => absent.length === least);
    return [...new Set(closest.map(({ needs, absent }) => absent[0] ?? needs[0]!))];
  }
}
