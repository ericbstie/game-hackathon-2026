// The numbers that decide how fast the game goes.
import type { Structure } from "./building/structures";
import type { Some } from "./resources";

export const START: Some = { dense: 250 };

/** You get all of it back when you remove it. */
export const COSTS: Record<Structure["id"], Some> = {
  drill: { dense: 20 },
  fastdrill: { dense: 150, obsidian: 75 },
  mixer: { dense: 150 },
  teleporter: { dense: 10 },
  store: { dense: 50 },
  extractor: { dense: 100 },
  turbine: { dense: 100 },
  filter: { dense: 500, obsidian: 200 },
  // mostly obsidian, because that piles up while you save dense ore for the filter
  station: { dense: 200, obsidian: 200 },
  solar: { dense: 200, obsidian: 400 },
};

/** how much faster everything digs and mixes than when the first world was approved; 1 to go back */
const SPEED = 2;
/** seconds between two lumps from anything that digs or pumps */
export const DIGGING = 2.4 / SPEED;
export const FAST_DIGGING = DIGGING / 2;
/** seconds to mix one: a mixing chamber keeps up with two drills */
export const MIXING = 2.4 / SPEED;
/** how many lumps a mixing chamber holds. It counts those on their way in, so with less than this a long pipe runs half empty. */
export const MIXER_ROOM = 48 * SPEED;
/** the hexagons of the Dyson sphere that one lump is good for, and how many are added each second */
export const HEXAGONS = 6;
export const PACE = 3;
