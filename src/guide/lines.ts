// Everything that the hologram above the builder tool says, in this order and one at a time. Each stays until it is done.
// [B] is drawn as a key.
import { COSTS } from "../balance";
import type { Building } from "../building/building";
import { type Structure, STRUCTURES } from "../building/structures";
import type { Game } from "../game";
import { isTank } from "../machines/machine";
import { SolarStation } from "../machines/solar";
import { isFree } from "../pipes/network";
import { LONGEST } from "../pipes/route";
import { entriesOf, type Resource, shortOf, type Some, sum } from "../resources";
import type { Ship } from "../ships/ship";
import type { Spaceship } from "../ships/spaceship";
import type { Planet, Rod, Spot } from "../world/planet";
import { SUN_AT, SUN_RADIUS } from "../world/sun";

const SUN = { centre: SUN_AT, radius: SUN_RADIUS };
/** Something in the world that a line can be about. */
export type Thing = Building | Ship | Spaceship | Spot | Rod | Planet | SolarStation | typeof SUN;
export interface Line {
  words: string;
  isDone(game: Game): boolean;
  /** What you have to have on you. How much you have already stands below the words, as it does for what you can't pay yet. */
  needs?: Some;
  /** Something else below the words. */
  note?(game: Game): string;
  /** Lights up the nearest of each of these. */
  about?(game: Game): Thing[][];
  /** What to click on in your bag when a machine is open. */
  puts?: Resource[];
  /** what to take from the build menu. The line waits until it is in there. */
  takes?: Structure["id"];
  /** which tool it needs */
  tool?: "pipe";
  /** You have to be in your spaceship for it. */
  flies?: true;
  /** Goes back to the line before it when that isn't done any more. */
  follows?: true;
}

const all = ({ buildings }: Game, ...ids: Structure["id"][]) =>
  buildings.all.filter(({ structure }) => ids.includes(structure.id));
const DRILLS = ["drill", "fastdrill", "electricdrill"] as const;
const hubOf = ({ buildings }: Game, building: Building) => buildings.pipes.network.hubs.get(building);
/** Those of them that pipes lead from to one of these. */
const joined = (game: Game, from: Building[], to: Building[]) =>
  from.filter((building) =>
    [...(hubOf(game, building)?.goals.keys() ?? [])].some((goal) => goal.building && to.includes(goal.building)),
  );
/** Whether a pipe can still start at one of them. */
const isOpen = (game: Game, from: Building[]) =>
  from.some((building) => hubOf(game, building)?.ports.some((port) => port.role !== "in" && isFree(port)));
/** The drills whose ore goes to no mixing chamber yet, and the mixing chambers that one pipe can reach from there. */
const unjoined = (game: Game) =>
  all(game, ...DRILLS).filter((drill) => !joined(game, [drill], all(game, "mixer")).length);
const within = (game: Game, drills: Building[]) =>
  all(game, "mixer").filter(({ place }) =>
    drills.some((drill) => drill.place.position.distanceTo(place.position) < LONGEST),
  );
const isUsed = ({ machine }: Building) => !!machine?.eaten;
const free = ({ world, buildings }: Game, kind: Spot["kind"]) =>
  world.planets.flatMap(({ spots }) => spots.filter((spot) => spot.kind === kind && !buildings.on(spot)));
/** The ore deposits on the first planet that are still free. */
const atHome = (game: Game) => free(game, "outcrop").filter(({ planet }) => planet === game.world.planets[0]);
const withSpot = ({ world }: Game, kind: Spot["kind"]) =>
  world.planets.filter(({ spots }) => spots.some((spot) => spot.kind === kind));
/** Whether you have been to the planet with these. */
const isFound = (game: Game, kind: Spot["kind"]) =>
  withSpot(game, kind).some((planet) => game.story.visited.has(planet));
/** All of these that stand on the planet with those. */
const near = (game: Game, kind: Spot["kind"], ...ids: Structure["id"][]) =>
  all(game, ...ids).filter(({ place }) => withSpot(game, kind).some((planet) => planet === place.planet));
/** The ships that go back and forth to the sun. */
const forSun = (game: Game) =>
  game.buildings.fleet.ships.filter(
    ({ schedule: { stops } }) =>
      stops.length > 1 &&
      all(game, "solar").some(
        ({ machine }) => machine instanceof SolarStation && stops.some(({ port }) => port === machine.dock),
      ),
  );

/** Whether the first drill is joined to the first mixing chamber, or that got something in another way. */
const isMixing = (game: Game) =>
  joined(game, all(game, ...DRILLS), all(game, "mixer")).length > 0 || all(game, "mixer").some(isUsed);
/** The mixing chambers on Cinder that get ore. */
const withOre = (game: Game) =>
  near(game, "volcano", "mixer").filter((mixer) => joined(game, near(game, "volcano", ...DRILLS), [mixer]).length);
const priceOf = (...ids: Structure["id"][]) => ids.reduce((sum, id) => sum + (COSTS[id].dense ?? 0), 0);
/** and a drill for where you fly to */
const WITH_SPACESHIP = priceOf("spaceship", "drill");
/** and some for the first coils */
const ON_CINDER = priceOf("extractor", "drill", "mixer") + 20;
/** from here on you don't wait long for that */
const MANY = 4;
/** how close to an ore deposit you land to go on there, in metres */
const BESIDE = 40;
/** two harvesters, a mixing chamber and a universe filter, and some for the first energy cubes */
const ON_TEMPEST = { dense: 200, coil: 40 };
const holds = ({ keys }: Game, ...codes: string[]) => codes.some((code) => keys.has(code));
const isUp = ({ craft }: Game) => !!craft?.isIn && !craft.isLanded;
/** The storage chests to get this much dense ore from: those that have it, else those with some, else where it is made. */
const chests = (game: Game, count: number) => {
  const stores = all(game, "store");
  const holding = (least: number) => stores.filter(({ machine }) => isTank(machine) && machine.counts.dense >= least);
  const ways = [holding(count), holding(1), stores.filter(({ place }) => place.planet === game.world.planets[0])];
  return ways.find(({ length }) => length) ?? stores;
};
const chestsFor = (game: Game, count: number) => chests(game, Math.max(1, count - game.bag.counts.dense));
const has = ({ bag }: Game, resource: Resource, count: number) => bag.counts[resource] >= count;

/** Says where to get dense ore when you can't pay for what this line has you build. */
export function payFor({ takes }: Line, game: Game): Line | null {
  const need = (takes && COSTS[takes].dense) || 0;
  if (!takes || has(game, "dense", need) || !all(game, "store").length) return null;
  return {
    words: "Take dense ore from a storage chest",
    note: () =>
      `${game.bag.counts.dense} of ${need} for the ${STRUCTURES.find(({ id }) => id === takes)!.name.toLowerCase()}`,
    isDone: () => false,
    about: () => [chestsFor(game, need)],
  };
}

/** For a drill that is too far from every mixing chamber. */
const mixerFor = (drills: number): Line => ({
  words: "Place a mixing chamber next to the new drill",
  follows: true,
  isDone: (game) =>
    joined(game, all(game, ...DRILLS), all(game, "mixer")).length >= drills ||
    within(game, unjoined(game)).length > 0 ||
    isFound(game, "volcano"),
  about: (game) => [unjoined(game)],
  takes: "mixer",
});

/** The three lines for a pipe: take it out, click on what it comes from, and click on where it goes. */
const pipe = (
  [take, start, end]: [string, string, string],
  from: (game: Game) => Building[],
  to: (game: Game) => Building[],
  isDone: Line["isDone"],
): Line[] => [
  {
    words: take,
    follows: true,
    isDone: (game) => game.builder.tool === "pipe" || isDone(game),
    about: (game) => [from(game)],
    tool: "pipe",
  },
  {
    words: start,
    follows: true,
    isDone: (game) => from(game).some((building) => game.builder.pipeTool.comesFrom(building)) || isDone(game),
    note: (game) => (isOpen(game, from(game)) ? "" : "or on the open end of its pipe"),
    about: (game) => [from(game)],
  },
  { words: end, follows: true, isDone, about: (game) => [to(game)] },
];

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
  ...pipe(
    ["Press [2] to take out the pipe", "Click on the drill", "Now click on the mixing chamber"],
    (game) => all(game, ...DRILLS),
    (game) => all(game, "mixer"),
    isMixing,
  ),
  {
    words: "Place a storage chest close by",
    isDone: (game) => all(game, "store").length > 0,
    about: (game) => [all(game, "mixer")],
    takes: "store",
  },
  ...pipe(
    ["Press [2] to pipe the dense ore into it", "Click on the mixing chamber", "Now click on the chest"],
    (game) => all(game, "mixer"),
    (game) => all(game, "store"),
    (game) => joined(game, all(game, "mixer"), all(game, "store")).length > 0,
  ),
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
  mixerFor(2),
  ...pipe(
    ["Press [2] to pipe the new drill to a mixing chamber", "Click on the new drill", "Now click on a mixing chamber"],
    unjoined,
    (game) => within(game, unjoined(game)),
    (game) => joined(game, all(game, ...DRILLS), all(game, "mixer")).length > 1 || isFound(game, "volcano"),
  ),
  // the spaceship
  {
    words: `Press [E] at a storage chest and take ${WITH_SPACESHIP} dense ore`,
    note: ({ bag }) => `${bag.counts.dense} of ${WITH_SPACESHIP} for a spaceship and a drill`,
    isDone: (game) => !!game.craft || has(game, "dense", WITH_SPACESHIP),
    about: (game) => [chestsFor(game, WITH_SPACESHIP)],
  },
  {
    words: "Build yourself a spaceship",
    isDone: ({ craft }) => !!craft,
    takes: "spaceship",
  },
  {
    words: "Hold [Space] to lift off",
    isDone: (game) => isUp(game) || isFound(game, "volcano"),
    flies: true,
  },
  {
    words: "Press [W] to fly where you look",
    isDone: (game) =>
      (isUp(game) && holds(game, "KeyW", "ArrowUp") && game.craft!.speed > 8) || isFound(game, "volcano"),
    flies: true,
  },
  {
    words: "Land at another ore deposit",
    isDone: (game) =>
      (!!game.craft?.isLanded &&
        atHome(game).some(({ position }) => position.distanceTo(game.craft!.position) < BESIDE)) ||
      !atHome(game).length ||
      isFound(game, "volcano"),
    about: (game) => [atHome(game)],
    flies: true,
  },
  {
    words: "Place a drill on the ore deposit",
    isDone: (game) => all(game, ...DRILLS).length > 2 || isFound(game, "volcano"),
    about: (game) => [atHome(game)],
    takes: "drill",
  },
  mixerFor(3),
  {
    words: "Pipe the new drill to a mixing chamber",
    follows: true,
    isDone: (game) => joined(game, all(game, ...DRILLS), all(game, "mixer")).length > 2 || isFound(game, "volcano"),
    about: (game) => [unjoined(game), within(game, unjoined(game))],
    tool: "pipe",
  },
  {
    words: `Press [E] at a storage chest and take ${ON_CINDER} dense ore`,
    note: (game) =>
      `${game.bag.counts.dense} of ${ON_CINDER}${all(game, ...DRILLS).length < MANY ? ", faster with more drills" : ""}`,
    isDone: (game) => has(game, "dense", ON_CINDER) || isFound(game, "volcano"),
    about: (game) => [chestsFor(game, ON_CINDER)],
  },
  // Cinder
  {
    words: "Find the planet Cinder!",
    isDone: (game) => isFound(game, "volcano"),
    about: (game) => [withSpot(game, "volcano")],
    flies: true,
  },
  {
    words: "Place a magma extractor on a volcano",
    isDone: (game) => all(game, "extractor").length > 0,
    about: (game) => [free(game, "volcano")],
    takes: "extractor",
  },
  {
    words: "Place an ore drill on the glass crystals close by",
    isDone: (game) => near(game, "volcano", ...DRILLS).length > 0,
    about: (game) => [free(game, "outcrop").filter(({ planet }) => withSpot(game, "volcano").includes(planet))],
    takes: "drill",
  },
  {
    words: "Place a mixing chamber close to both",
    isDone: (game) => near(game, "volcano", "mixer").length > 0,
    about: (game) => [near(game, "volcano", ...DRILLS), all(game, "extractor")],
    takes: "mixer",
  },
  ...pipe(
    ["Press [2] to pipe the ore into it", "Click on the drill", "Now click on the mixing chamber"],
    (game) => near(game, "volcano", ...DRILLS),
    (game) => near(game, "volcano", "mixer"),
    (game) => withOre(game).length > 0 || game.story.met.has("obsidian"),
  ),
  ...pipe(
    ["Press [2] to pipe the magma into it", "Click on the magma extractor", "Now click on the mixing chamber"],
    (game) => all(game, "extractor"),
    withOre,
    (game) => joined(game, all(game, "extractor"), withOre(game)).length > 0 || game.story.met.has("obsidian"),
  ),
  {
    words: "Press [E] at the mixing chamber and take the obsidian",
    follows: true,
    isDone: (game) => has(game, "obsidian", 1) || game.story.met.has("coil"),
    about: (game) => [withOre(game)],
  },
  {
    words: "Press [E] at the same chamber and put in dense ore and obsidian",
    isDone: ({ story }) => story.met.has("coil"),
    about: (game) => [withOre(game).length ? withOre(game) : near(game, "volcano", "mixer")],
    puts: ["dense", "obsidian"],
  },
  {
    words: `Make ${ON_TEMPEST.coil} obsidian coils and take them`,
    needs: { coil: ON_TEMPEST.coil },
    isDone: (game) => has(game, "coil", ON_TEMPEST.coil) || isFound(game, "bolt"),
    about: (game) => [all(game, "mixer")],
  },
  {
    words: `Press [E] at a storage chest and take ${ON_TEMPEST.dense} dense ore`,
    needs: { dense: ON_TEMPEST.dense },
    isDone: (game) => has(game, "dense", ON_TEMPEST.dense) || isFound(game, "bolt"),
    about: (game) => [chestsFor(game, ON_TEMPEST.dense)],
  },
  // Tempest
  {
    words: "Find the planet Tempest!",
    isDone: (game) => isFound(game, "bolt"),
    about: (game) => [withSpot(game, "bolt")],
    flies: true,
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
    about: ({ builder }) => [builder.rods],
  },
  {
    words: "Place a mixing chamber close by",
    isDone: (game) => near(game, "bolt", "mixer").length > 0,
    about: (game) => [all(game, "harvester")],
    takes: "mixer",
  },
  ...pipe(
    ["Press [2] to pipe the charge into it", "Click on the harvester", "Now click on the mixing chamber"],
    (game) => all(game, "harvester"),
    (game) => near(game, "bolt", "mixer"),
    (game) =>
      joined(game, all(game, "harvester"), near(game, "bolt", "mixer")).length > 0 || game.story.met.has("cube"),
  ),
  {
    words: "Press [E] at it and click on your dense ore",
    follows: true,
    isDone: ({ story }) => story.met.has("cube"),
    about: (game) => [near(game, "bolt", "mixer")],
    puts: ["dense"],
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
    puts: ["cube"],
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
    words: "Save up for a solar station",
    isDone: (game) => all(game, "solar").length > 0 || !entriesOf(shortOf(game.bag.counts, COSTS.solar)).length,
    takes: "solar",
  },
  {
    words: "Fly to the sun!",
    follows: true,
    isDone: (game) => all(game, "solar").length > 0 || game.camera.position.distanceTo(SUN_AT) < 420,
    about: () => [[SUN]],
    flies: true,
  },
  {
    words: "Place the solar station in orbit",
    isDone: (game) => all(game, "solar").length > 0,
    about: () => [[SUN]],
    flies: true,
    takes: "solar",
  },
  {
    words: "Press [E] at the solar station and put in coils and dense ore",
    follows: true,
    flies: true,
    isDone: (game) => all(game, "solar").some(isUsed),
    about: (game) => [all(game, "solar")],
    puts: ["coil", "dense"],
  },
  {
    words: "Place a space station where you make coils",
    isDone: (game) => all(game, "station").length > 0 || game.world.sphere.isComplete,
    takes: "station",
  },
  {
    words: "Press [E] at its cargo ship and plan a trip to the sun",
    isDone: (game) => forSun(game).length > 0 || game.world.sphere.isComplete,
    about: (game) => [game.buildings.fleet.ships],
    follows: true,
  },
  {
    words: "Fill it with coils and dense ore, by hand or with pipes",
    follows: true,
    isDone: (game) => forSun(game).some(({ counts }) => sum(counts) > 0) || game.world.sphere.isComplete,
    about: (game) => [forSun(game)],
    puts: ["coil", "dense"],
  },
  {
    words: "Finish the Dyson sphere",
    note: ({ world }) => `${Math.floor(world.sphere.share * 100)}%`,
    isDone: ({ world }) => world.sphere.isComplete,
    about: (game) => [all(game, "solar")],
  },
  {
    words: "Pull the lever!",
    flies: true,
    isDone: ({ world }) => world.sphere.isShut,
    about: (game) => [all(game, "solar").flatMap(({ machine }) => (machine instanceof SolarStation ? [machine] : []))],
  },
];
