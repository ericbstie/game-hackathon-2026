// What you have met so far, what can be built because of that, and where to go next. The game starts small and grows with what
// you find.
import type { Bag } from "./bag";
import type { Buildings } from "./building/buildings";
import type { Structure } from "./building/structures";
import { isTank } from "./machines/machine";
import { entriesOf, type Resource, type Some } from "./resources";
import type { SpotKind } from "./world/ground";
import type { Planet } from "./world/planet";

type Id = Structure["id"];

interface Now {
  met: Set<Resource>;
  bag: Bag;
  buildings: Buildings;
  /** the planet that you stand on */
  ground?: Planet;
}
/** What each building waits for. */
const WAITS: Partial<Record<Id, (now: Now) => boolean>> = {
  // the tip to save up for one comes after the second drill, wherever you are
  extractor: ({ ground, buildings: { all } }) =>
    has(ground, "volcano") || all.filter(({ structure }) => structure.gives).length > 1,
  turbine: ({ ground }) => has(ground, "geyser"),
  fastdrill: ({ met }) => met.has("obsidian"),
  station: ({ ground }) => has(ground, "bolt"),
  harvester: ({ ground }) => has(ground, "bolt"),
  filter: ({ met }) => met.has("cube"),
  electricdrill: (now) => runs(now, "filter"),
  solar: ({ buildings: { all } }) => all.some(({ structure }) => structure.id === "electricdrill"),
};
/** Where the game takes you: the planet with this on it, once you can do something there. */
const JOURNEY: [found: SpotKind, isReady: (now: Now) => boolean][] = [
  ["volcano", (now) => runs(now, "mixer")],
  ["bolt", ({ met }) => met.has("coil")],
];
const runs = ({ buildings: { all } }: Now, id: Id) =>
  all.some(({ structure, machine }) => structure.id === id && machine?.eaten);
const has = (planet: Planet | undefined, wanted: SpotKind) => !!planet?.spots.some(({ kind }) => kind === wanted);

export class Story {
  /** the resources that you have had or seen in a machine */
  readonly met = new Set<Resource>();
  /** the buildings you can choose, for good */
  readonly offers: Set<Id>;
  /** those you haven't looked at yet */
  readonly fresh = new Set<Id>();
  /** the planets that you have stood on */
  readonly visited = new Set<Planet>();
  /** where to go next, or null when there is still enough to do where you have been */
  next: Planet | "sun" | null = null;
  onOffer = () => {};

  constructor(
    private readonly ids: Id[],
    private readonly planets: Planet[],
  ) {
    this.offers = new Set(ids.filter((id) => !WAITS[id]));
  }

  /** `ground` is the planet that you stand on. */
  update(bag: Bag, buildings: Buildings, ground?: Planet) {
    this.meet(bag.counts);
    for (const { structure, machine } of buildings.all) {
      if (structure.gives) this.met.add(structure.gives);
      if (isTank(machine)) this.meet(machine.counts);
    }
    if (ground) this.visited.add(ground);
    const now = { met: this.met, bag, buildings, ground };
    this.offer(this.ids.filter((id) => !this.offers.has(id) && WAITS[id]!(now)));
    this.next = this.findNext(now);
  }
  private findNext(now: Now) {
    for (const [found, isReady] of JOURNEY) {
      const planet = this.planets.find((one) => has(one, found));
      if (planet && !this.visited.has(planet)) return isReady(now) ? planet : null;
    }
    const isThere = now.buildings.all.some(({ structure }) => structure.id === "solar");
    return this.offers.has("solar") && !isThere ? "sun" : null;
  }
  /** For trying out the end without playing up to it. */
  skip() {
    this.offer(this.ids.filter((id) => !this.offers.has(id)));
  }
  private meet(some: Some) {
    for (const [resource] of entriesOf(some)) this.met.add(resource);
  }
  private offer(ids: Id[]) {
    if (!ids.length) return;
    for (const id of ids) {
      this.offers.add(id);
      this.fresh.add(id);
    }
    this.onOffer();
  }
}
