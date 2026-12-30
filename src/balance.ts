// The numbers that decide how fast the game goes.
import type { Structure } from "./building/structures";
import type { Some } from "./resources";

export const START: Some = { dense: 20 };

/** Nothing means that it's free. You get all of it back when you remove it. */
export const COSTS: Record<Structure["id"], Some> = {
  drill: { dense: 2 },
  mixer: { dense: 15 },
  teleporter: {},
  store: {},
  extractor: {},
  turbine: {},
  filter: {},
  station: {},
  solar: {},
};

/** seconds between two lumps from anything that digs or pumps */
export const DIGGING = 2.4;
/** seconds to mix one */
export const MIXING = 1.2;
/** lumps a full universe filter burns each second: it takes three machines to keep it full */
export const BURNING = 3 / DIGGING;
/** the hexagons of the Dyson sphere that one lump is good for */
export const HEXAGONS = 6;
