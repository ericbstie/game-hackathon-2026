// Everything that the hologram above the builder tool says, in this order and one at a time. Each stays until it is done.
// [B] is drawn as a key.
import { COSTS } from "../balance";
import type { Building } from "../building/building";
import type { Structure } from "../building/structures";
import type { Game } from "../game";
import { entriesOf, type Resource, shortOf, type Some } from "../resources";
import type { Ship } from "../ships/ship";
import type { Planet, Spot } from "../world/planet";
import { SUN_AT, SUN_RADIUS } from "../world/sun";

const SUN = { centre: SUN_AT, radius: SUN_RADIUS };
/** Something in the world that a line can be about. */
export type Thing = Building | Ship | Spot | Planet | typeof SUN;
export interface Line {
  words: string;
  isDone(game: Game): boolean;
  /** What you have to have on you. How much you have already stands below the words, as it does for what you can't pay yet. */
  needs?: Some;
  /** Something else below the words. */
  note?(game: Game): string;
  /** Lights up the nearest of each of these. */
  about?(game: Game): Thing[][];
  /** what to take from the build menu. The line waits until it is in there. */
  takes?: Structure["id"];
  /** which tool it needs */
  tool?: "pipe";
  /** Goes back to the line before it when that isn't done any more. */
  follows?: true;
}

const all = ({ buildings }: Game, ...ids: Structure["id"][]) =>
  buildings.all.filter(({ structure }) => ids.includes(structure.id));
const DRILLS = ["drill", "fastdrill", "electricdrill"] as const;
const isUsed = ({ machine }: Building) => !!machine?.eaten;
const free = ({ world, buildings }: Game, kind: Spot["kind"]) =>
  world.planets.flatMap(({ spots }) => spots.filter((spot) => spot.kind === kind && !buildings.on(spot)));
const withSpot = ({ world }: Game, kind: Spot["kind"]) =>
  world.planets.filter(({ spots }) => spots.some((spot) => spot.kind === kind));
/** Whether you have been to the planet with these. */
const isFound = (game: Game, kind: Spot["kind"]) =>
  withSpot(game, kind).some((planet) => game.story.visited.has(planet));
const isOn = (planets: Planet[], { place }: Building) => planets.some((planet) => planet === place.planet);

const priceOf = (...ids: Structure["id"][]) => ids.reduce((sum, id) => sum + (COSTS[id].dense ?? 0), 0);
const ON_CINDER = priceOf("extractor", "drill", "mixer");
const has = ({ bag }: Game, resource: Resource, count: number) => bag.counts[resource] >= count;

export const LINES: Line[] = [
  // Prism
  {
    words: "Press [B] to open the build menu",
    isDone: (game) => game.builder.circle.isOpen || !!game.buildings.all.length,
  },
  {
    words: "Place an ore drill on a deposit",
    isDone: (game) => all(game, ...DRILLS).length > 0,
    about: (game) => [free(game, "outcrop")],
    takes: "drill",
  },
  {
    words: "Place a mixing chamber next to it",
    isDone: (game) => all(game, "mixer").length > 0,
    about: (game) => [all(game, ...DRILLS)],
    takes: "mixer",
  },
  {
    words: "Press [2] and connect them with a pipe",
    follows: true,
    isDone: (game) => all(game, "mixer").some(isUsed),
    about: (game) => [all(game, ...DRILLS), all(game, "mixer")],
    tool: "pipe",
  },
  {
    words: "Pipe the dense ore into a storage chest",
    isDone: (game) => all(game, "store").some(isUsed),
    about: (game) => [all(game, "store"), all(game, "mixer")],
    takes: "store",
  },
  {
    words: "Press [E] at the chest and take the dense ore",
    follows: true,
    isDone: ({ inventory }) => inventory.taken > 0,
    about: (game) => [all(game, "store")],
  },
  {
    words: "Place a drill on another deposit",
    isDone: (game) => all(game, ...DRILLS).length > 1,
    about: (game) => [free(game, "outcrop")],
    takes: "drill",
  },
  {
    words: `Take ${ON_CINDER} dense ore from your chests`,
    needs: { dense: ON_CINDER },
    isDone: (game) => has(game, "dense", ON_CINDER) || isFound(game, "volcano"),
    about: (game) => [all(game, "store")],
  },
  { words: "Hold [Space] to lift off", isDone: (game) => game.player.did.fly || isFound(game, "volcano") },
  {
    words: "Press [W] to fly where you look",
    isDone: (game) => (game.player.did.travel && game.player.air > 4) || isFound(game, "volcano"),
    about: (game) => [withSpot(game, "volcano")],
  },
  {
    words: "Hold [Shift] to fly faster",
    isDone: (game) => (game.player.flying && game.player.boost > 0.5) || isFound(game, "volcano"),
    about: (game) => [withSpot(game, "volcano")],
  },
  // Cinder
  {
    words: "Find the planet Cinder!",
    isDone: (game) => isFound(game, "volcano"),
    about: (game) => [withSpot(game, "volcano")],
  },
  {
    words: "Place a magma extractor on a volcano",
    isDone: (game) => all(game, "extractor").length > 0,
    about: (game) => [free(game, "volcano")],
    takes: "extractor",
  },
  {
    words: "Place an ore drill close by",
    isDone: (game) => all(game, ...DRILLS).some((drill) => isOn(withSpot(game, "volcano"), drill)),
    about: (game) => [free(game, "outcrop").filter(({ planet }) => withSpot(game, "volcano").includes(planet))],
    takes: "drill",
  },
  {
    words: "Pipe the ore and the magma into one mixing chamber",
    isDone: ({ story }) => story.met.has("obsidian"),
    about: (game) => [
      all(game, "extractor"),
      all(game, "drill").filter((drill) => isOn(withSpot(game, "volcano"), drill)),
      all(game, "mixer").filter((mixer) => isOn(withSpot(game, "volcano"), mixer)),
    ],
    takes: "mixer",
  },
  {
    words: "Mix dense ore and obsidian into a coil",
    isDone: ({ story }) => story.met.has("coil"),
    about: (game) => [all(game, "mixer")],
  },
  {
    words: "Make 10 obsidian coils and take them",
    needs: { coil: 10 },
    isDone: (game) => has(game, "coil", 10) || isFound(game, "bolt"),
    about: (game) => [all(game, "mixer")],
  },
  {
    words: "Take 85 dense ore from your chests",
    needs: { dense: 85 },
    isDone: (game) => has(game, "dense", 85) || isFound(game, "bolt"),
    about: (game) => [all(game, "store")],
  },
  // Tempest
  {
    words: "Find the planet Tempest!",
    isDone: (game) => isFound(game, "bolt"),
    about: (game) => [withSpot(game, "bolt")],
  },
  {
    words: "Place an energy harvester next to a lightning bolt",
    isDone: (game) => all(game, "harvester").length > 0,
    about: (game) => [free(game, "bolt")],
    takes: "harvester",
  },
  {
    words: "Put its coil around the bolt",
    follows: true,
    isDone: (game) => all(game, "harvester").some(({ rod }) => rod),
    about: (game) => [free(game, "bolt")],
  },
  {
    words: "Mix the charge and dense ore into an energy cube",
    isDone: ({ story }) => story.met.has("cube"),
    about: (game) => [
      all(game, "harvester"),
      all(game, "mixer").filter((mixer) => isOn(withSpot(game, "bolt"), mixer)),
    ],
    takes: "mixer",
  },
  {
    words: "Place a universe filter",
    isDone: (game) => all(game, "filter").length > 0,
    takes: "filter",
  },
  {
    words: "Press [E] at the filter and put energy cubes in",
    follows: true,
    isDone: (game) => all(game, "filter").some(isUsed),
    about: (game) => [all(game, "filter")],
  },
  {
    words: "Place an electric drill on Tempest",
    isDone: (game) => all(game, "electricdrill").length > 0,
    about: (game) => [
      withSpot(game, "bolt")
        .flatMap(({ spots }) => spots)
        .filter(({ kind }) => kind === "outcrop"),
    ],
    takes: "electricdrill",
  },
  // the sun
  {
    words: "Save up for a solar station, and fly to the sun!",
    isDone: (game) =>
      all(game, "solar").length > 0 ||
      (!entriesOf(shortOf(game.bag.counts, COSTS.solar)).length && game.camera.position.distanceTo(SUN_AT) < 420),
    about: () => [[SUN]],
    takes: "solar",
  },
  {
    words: "Place the solar station in orbit",
    follows: true,
    isDone: (game) => all(game, "solar").length > 0,
    about: () => [[SUN]],
    takes: "solar",
  },
  {
    words: "Press [E] at the solar station and put in coils and dense ore",
    follows: true,
    isDone: (game) => all(game, "solar").some(isUsed),
    about: (game) => [all(game, "solar")],
  },
  {
    words: "Place a space station where you make coils",
    isDone: (game) => all(game, "station").length > 0 || game.world.sphere.isComplete,
    takes: "station",
  },
  {
    words: "Press [E] at its ship and plan a trip to the sun",
    isDone: (game) =>
      game.buildings.fleet.ships.some(({ schedule }) => schedule.stops.length > 1) || game.world.sphere.isComplete,
    about: (game) => [game.buildings.fleet.ships],
    follows: true,
  },
  {
    words: "Finish the Dyson sphere",
    note: ({ world }) => `${Math.floor(world.sphere.share * 100)}%`,
    isDone: ({ world }) => world.sphere.isComplete,
    about: (game) => [all(game, "solar")],
  },
  {
    words: "Pull the lever!",
    isDone: ({ world }) => world.sphere.isShut,
    about: (game) => [all(game, "solar")],
  },
];
