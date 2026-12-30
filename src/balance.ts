// The numbers that decide how fast the game goes.
import type { Structure } from "./building/structures";
import type { Some } from "./resources";

export const START: Some = { dense: 150 };

/** You get all of it back when you remove it. */
export const COSTS: Record<Structure["id"], Some> = {
  drill: { dense: 20 },
  fastdrill: { dense: 45, obsidian: 25 },
  mixer: { dense: 45 },
  teleporter: { dense: 20 },
  store: { dense: 20 },
  extractor: { dense: 40 },
  harvester: { dense: 40, obsidian: 25 },
  turbine: { dense: 40 },
  filter: { dense: 200, obsidian: 150 },
  // half obsidian or more, because that piles up while you save dense ore for the filter
  station: { dense: 75, obsidian: 75 },
  solar: { dense: 75, obsidian: 125 },
};

/** seconds between two lumps from anything that digs or pumps */
export const DIGGING = 2.4;
export const FAST_DIGGING = DIGGING / 2;
/** the same for a harvester */
export const CHARGING = 9.6;
/** seconds to mix one: a mixing chamber keeps up with two drills */
export const MIXING = 2.4;
/** the same for an energy cube: a mixing chamber keeps up with the two harvesters of one bolt */
export const CUBING = 9.6;
/** how long an energy cube keeps a universe filter running, a little longer than one bolt takes to make the next */
export const FILTERING = 12;
/** how many lumps a mixing chamber holds. It counts those on their way in, so with less than this a long pipe runs half empty. */
export const MIXER_ROOM = 48;
/** the hexagons of the Dyson sphere that one lump is good for, and how many are added each second */
export const HEXAGONS = 6;
export const PACE = 3;
