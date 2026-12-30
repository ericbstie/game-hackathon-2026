// What you have met so far, and what can be built because of that. The game starts small and grows with what you find.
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
  store: ({ ground }) => has(ground, "volcano"),
  fastdrill: ({ met }) => met.has("obsidian"),
  // later than the drill, so they don't come together
  filter: ({ bag }) => bag.counts.obsidian > 0,
  station: ({ buildings }) => stands(buildings, "filter"),
  solar: ({ buildings }) => stands(buildings, "station"),
};
const has = (planet: Planet | undefined, wanted: SpotKind) => !!planet?.spots.some(({ kind }) => kind === wanted);
const stands = ({ all }: Buildings, id: Id) => all.some(({ structure }) => structure.id === id);

export class Story {
  /** the resources that you have had or seen in a machine */
  readonly met = new Set<Resource>();
  /** the buildings you can choose, for good */
  readonly offers: Set<Id>;
  /** those you haven't looked at yet */
  readonly fresh = new Set<Id>();
  onOffer = () => {};

  constructor(private readonly ids: Id[]) {
    this.offers = new Set(ids.filter((id) => !WAITS[id]));
  }

  /** `ground` is the planet that you stand on. */
  update(bag: Bag, buildings: Buildings, ground?: Planet) {
    this.meet(bag.counts);
    for (const { structure, machine } of buildings.all) {
      if (structure.gives) this.met.add(structure.gives);
      if (isTank(machine)) this.meet(machine.counts);
    }
    this.offer(this.ids.filter((id) => !this.offers.has(id) && WAITS[id]!({ met: this.met, bag, buildings, ground })));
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
