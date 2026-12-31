// The numbers that decide how fast the game goes.
import type { Structure } from "./building/structures";
import type { Some } from "./resources";

export const START: Some = { dense: 150 };

/** You get all of it back when you remove it. */
export const COSTS: Record<Structure["id"], Some> = {
  drill: { dense: 20 },
  fastdrill: { dense: 45, obsidian: 25 },
  electricdrill: { dense: 40, coil: 5, cube: 5 },
  mixer: { dense: 45 },
  store: { dense: 20 },
  spaceship: { dense: 60 },
  extractor: { dense: 40 },
  harvester: { dense: 20, coil: 5 },
  turbine: { dense: 40 },
  // from here on mostly coils, so that large things don't take thousands of dense ore
  station: { dense: 35, coil: 10 },
  filter: { dense: 80, coil: 30 },
  solar: { dense: 40, coil: 30, cube: 12 },
};

/** seconds between two lumps from anything that digs or pumps */
export const DIGGING = 2.4;
export const FAST_DIGGING = DIGGING / 2;
export const ELECTRIC_DIGGING = DIGGING / 4;
/** the same for a harvester */
export const CHARGING = 9.6;
/** seconds to mix one: a mixing chamber keeps up with two drills */
export const MIXING = 2.4;
/** the same for an obsidian coil: a mixing chamber keeps up with two that make dense ore */
export const COILING = 4.8;
/** the same for an energy cube: a mixing chamber keeps up with the two harvesters of one bolt */
export const CUBING = 9.6;
/** how long an energy cube keeps a universe filter running, a little longer than one bolt takes to make the next */
export const FILTERING = 12;
/** How many lumps a mixing chamber holds. It is this much so that you don't have to come back all the time when you fill it by
 * hand: half of it in dense ore makes 20 coils. */
export const MIXER_ROOM = 160;
/** how many lumps a ship holds: about five trips fill the Dyson sphere */
export const SHIP_ROOM = 240;
/** what one hexagon of the Dyson sphere is made of */
export const HEXAGON: Some = { coil: 1, dense: 2 };
/** how many of them are added each second, when there is enough */
export const PACE = 3;
