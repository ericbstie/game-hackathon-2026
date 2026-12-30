// The numbers that decide how fast the game goes.
import type { Structure } from "./building/structures";
import type { Some } from "./resources";

export const START: Some = { dense: 20 };

/** You get all of it back when you remove it. */
export const COSTS: Record<Structure["id"], Some> = {
  drill: { dense: 2 },
  fastdrill: { dense: 2, obsidian: 25 },
  mixer: { dense: 15 },
  teleporter: { dense: 1 },
  store: { dense: 5 },
  extractor: { dense: 40 },
  turbine: { dense: 40 },
  filter: { dense: 100, obsidian: 50 },
  station: { dense: 100 },
  solar: { dense: 120, obsidian: 75 },
};

/** seconds between two lumps from anything that digs or pumps */
export const DIGGING = 2.4;
export const FAST_DIGGING = DIGGING / 2;
/** seconds to mix one: a mixing chamber keeps up with two drills */
export const MIXING = 2.4;
/** how many lumps a mixing chamber holds. It counts those on their way in, so with less than this a long pipe runs half empty. */
export const MIXER_ROOM = 48;
/** the hexagons of the Dyson sphere that one lump is good for, and how many are added each second */
export const HEXAGONS = 6;
export const PACE = 3;
