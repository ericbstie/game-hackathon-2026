// Everything that can be built.
import { CHARGING, COSTS, DIGGING, ELECTRIC_DIGGING, FAST_DIGGING } from "../balance";
import { MIXER_INLETS } from "../machines/mixer";
import { PROJECTOR, SOLAR_HITBOXES } from "../machines/solar";
import { DECK, DOCK } from "../machines/station";
import { TAU, type XYZ } from "../math";
import type { Resource, Some } from "../resources";
import type { SpotKind } from "../world/ground";
import type { Hitbox } from "../world/hitbox";

/** What a pipe entry does. Whatever goes in at a `through` can come out at another. */
export type Role = "in" | "out" | "through";

/** A white horn that ends in a pipe entry. Its path is in metres from the foot of the machine, with how thick it is there. */
export interface Spout {
  path: [...XYZ, number][];
  out: XYZ;
  role: Role;
  inlet?: number;
}
/** Where a pipe can be joined, in model units, and the way it leaves. */
export interface Port {
  at: XYZ;
  out: XYZ;
  role: Role;
}
/** Something round to bump into, in model units: where it stands, how wide it is from bottom to top, and how tall. */
export interface Body {
  x: number;
  z: number;
  r: number[];
  top: number;
}
export interface Structure {
  id:
    | "extractor"
    | "drill"
    | "fastdrill"
    | "electricdrill"
    | "turbine"
    | "harvester"
    | "filter"
    | "mixer"
    | "store"
    | "teleporter"
    | "station"
    | "solar";
  name: string;
  cost: Some;
  /** the only kind of place it fits; `open` is any level ground, `orbit` anywhere around the sun */
  place: SpotKind | "open" | "orbit";
  where: string;
  scale: number;
  /** how far above its place it stands, in model units */
  lift: number;
  /** how far above it the glow on a free place starts, when that is not where it stands */
  mark?: number;
  /** the side that turns to face you, as an angle */
  front: number;
  /** the resource it digs up */
  gives?: Resource;
  /** seconds between two lumps of that */
  every: number;
  /** what it can take the place of: something with the same ports */
  over?: Structure["id"][];
  /** what has to be on the same planet */
  beside?: SpotKind;
  /** a part that turns, and how fast */
  moving?: { model: string; at: XYZ; spin: number };
  spouts: Spout[];
  ports: Port[];
  /** where you can aim to pick it, and how far beside it still counts, in model units */
  heights: number[];
  girth: number;
  /** what you bump into when the outline of the model won't do */
  bodies?: Body[];
  /** the same for what is in orbit */
  hitboxes?: Hitbox[];
  /** how much it heaves when something goes in or out */
  heave: number;
  /** only for what doesn't fit just one spot: how much level ground it needs, and how close by it can be put down, in metres */
  wide: number;
  near: number;
  /** seconds after building it that nothing is in the way of looking at it */
  fresh: number;
  /** whether it comes with a second part, that goes around a bolt close by */
  isWired?: boolean;
  /** only one per planet, or around the sun */
  one?: boolean;
}

type Options = Omit<
  Structure,
  "cost" | "ports" | "spouts" | "heights" | "girth" | "heave" | "wide" | "near" | "fresh" | "lift" | "every"
> &
  Partial<Pick<Structure, "ports" | "heights" | "girth" | "heave" | "wide" | "near" | "fresh" | "lift" | "every">> & {
    spouts?: (Omit<Spout, "role"> & { role?: Role })[];
  };
function structure({ spouts = [], ...options }: Options): Structure {
  const lift = options.lift ?? 0;
  const horns = spouts.map((spout) => ({ ...spout, role: spout.role ?? (options.gives ? "through" : "in") }));
  const ports = horns.map(({ path, out, role }) => {
    const [x, y, z] = path.at(-1)!;
    return { at: [x / options.scale, y / options.scale, z / options.scale] as XYZ, out, role };
  });
  return {
    cost: COSTS[options.id],
    ports,
    heights: [0.4, lift + 0.6],
    girth: 1.15,
    heave: 0.055,
    wide: 0,
    near: 10,
    fresh: 2.5,
    every: DIGGING,
    ...options,
    lift,
    spouts: horns,
  };
}

const quarters = [0, 1, 2, 3].map((i) => (i * TAU) / 4);

/** The same for all drills, so that one fits in the place of another. */
const DRILL: Omit<Options, "id" | "name"> = {
  place: "outcrop",
  where: "an ore deposit",
  scale: 1.6,
  front: (Math.PI * 2) / 3,
  gives: "ore",
  spouts: [
    {
      path: [
        [0, 2.35, -0.35, 0.34],
        [0, 2.17, -0.95, 0.42],
        [0, 1.6, -1.4, 0.55],
        [0, 1.31, -1.9, 0.6],
        [0, 1.3, -2.65, 0.6],
      ],
      out: [0, 0, -1],
    },
    {
      path: [
        [0.3, 2.35, 0.175, 0.34],
        [0.82, 2.17, 0.475, 0.42],
        [1.21, 1.6, 0.7, 0.55],
        [1.645, 1.31, 0.95, 0.6],
        [2.295, 1.3, 1.325, 0.6],
      ],
      out: [0.866, 0, 0.5],
    },
  ],
};

export const STRUCTURES = [
  structure({
    id: "extractor",
    name: "Magma extractor",
    place: "volcano",
    where: "a volcano",
    scale: 4.4,
    lift: 0.77,
    mark: 0.2,
    front: Math.PI * 0.75,
    gives: "magma",
    spouts: [
      {
        path: [
          [3.5, 2.4, 0.5, 0.62],
          [3.75, 0.6, 0.5, 0.6],
          [4.4, -1.3, 0.3, 0.6],
          [5.4, -1.73, 0.05, 0.6],
          [6.3, -1.75, 0, 0.6],
        ],
        out: [1, 0, 0],
      },
      {
        path: [
          [0, 3, -2.1, 0.5],
          [0, 2.5, -3.7, 0.55],
          [0, 0.2, -4.2, 0.58],
          [0, -1.35, -4.6, 0.6],
          [0, -1.73, -5.4, 0.6],
          [0, -1.75, -6.3, 0.6],
        ],
        out: [0, 0, -1],
      },
    ],
  }),
  structure({ id: "drill", name: "Ore drill", ...DRILL, moving: { model: "bit", at: [0, 0, 0], spin: 1 } }),
  structure({
    ...DRILL,
    id: "fastdrill",
    name: "Obsidian drill",
    every: FAST_DIGGING,
    over: ["drill"],
    moving: { model: "crown", at: [0, 0, 0], spin: 0.5 },
  }),
  structure({
    ...DRILL,
    id: "electricdrill",
    name: "Electric drill",
    where: "an ore deposit on Tempest",
    every: ELECTRIC_DIGGING,
    over: ["drill", "fastdrill"],
    beside: "bolt",
    moving: { model: "crown", at: [0, 0, 0], spin: 0.5 },
  }),
  structure({
    id: "turbine",
    name: "Geyser turbine",
    place: "geyser",
    where: "a geyser",
    scale: 1.7,
    front: -Math.PI * 0.75,
    gives: "steam",
    moving: { model: "fan", at: [0, 1.78, 0], spin: 4 },
    spouts: [
      {
        path: [
          [-0.4, 1.45, 0, 0.4],
          [-1, 1.42, 0, 0.46],
          [-1.6, 1.31, 0, 0.59],
          [-2.35, 1.3, 0, 0.6],
        ],
        out: [-1, 0, 0],
      },
      {
        path: [
          [0, 1.45, -0.4, 0.4],
          [0, 1.42, -1, 0.46],
          [0, 1.31, -1.6, 0.59],
          [0, 1.3, -2.35, 0.6],
        ],
        out: [0, 0, -1],
      },
    ],
  }),
  structure({
    id: "harvester",
    name: "Energy harvester",
    place: "open",
    where: "a lightning bolt close by",
    isWired: true,
    scale: 2,
    front: 0,
    gives: "charge",
    every: CHARGING,
    wide: 2.6,
    near: 6,
    girth: 1,
    heights: [0.4, 1.1, 1.8, 2.4],
    heave: 0.012,
    bodies: [
      {
        x: 0,
        z: 0,
        r: [1.1, 1.06, 1, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.95, 1, 0.94, 0.34, 0.2],
        top: 2.9,
      },
      { x: 0, z: 0.75, r: [0.5, 0.5, 0.45], top: 1.05 },
    ],
    spouts: [
      {
        path: [
          [0, 1.2, 1.9, 0.52],
          [0, 1.2, 2.4, 0.57],
          [0, 1.2, 3, 0.6],
        ],
        out: [0, 0, 1],
        role: "out",
      },
    ],
  }),
  structure({
    id: "filter",
    name: "Universe filter",
    place: "open",
    where: "open, level ground",
    one: true,
    scale: 5.5,
    front: 0,
    wide: 3.3,
    girth: 0.6,
    heights: [0.3, 1, 1.8, 2.6],
    heave: 0.012,
    ports: quarters.map((a) => ({
      at: [Math.sin(a) * 0.7, 0.27, Math.cos(a) * 0.7],
      out: [Math.sin(a), 0, Math.cos(a)],
      role: "in",
    })),
  }),
  structure({
    id: "mixer",
    name: "Mixing chamber",
    place: "open",
    where: "open, level ground",
    scale: 2.4,
    front: 0,
    wide: 3.1,
    near: 7.5,
    girth: 0.95,
    heights: [0.5, 1.2, 1.9, 2.5],
    heave: 0.016,
    moving: { model: "stirrer", at: [0, 2.86, 0], spin: 0.3 },
    bodies: [
      {
        x: 0,
        z: 0,
        r: [
          1.09, 1.06, 1.02, 0.98, 0.95, 0.87, 0.84, 0.86, 0.87, 0.88, 0.88, 0.88, 0.87, 0.86, 0.85, 0.84, 0.82, 0.77,
          0.69, 0.58,
        ],
        top: 2.8,
      },
      ...MIXER_INLETS.map((a) => ({
        x: Math.sin(a) * 1.167,
        z: Math.cos(a) * 1.167,
        r: Array<number>(12).fill(0.2),
        top: 2.5,
      })),
    ],
    // one way out at the front, and three pipes that climb the outside and pour in at the top
    spouts: [
      {
        path: [
          [0, 1.2, 1.9, 0.5],
          [0, 1.2, 2.5, 0.58],
          [0, 1.2, 3.3, 0.6],
        ],
        out: [0, 0, 1],
        role: "out",
      },
      ...MIXER_INLETS.map((a, inlet) => ({
        inlet,
        role: "in" as const,
        out: [Math.sin(a), 0, Math.cos(a)] as XYZ,
        path: (
          [
            [1.3, 6.02, 0.34],
            [2.02, 6.08, 0.38],
            [2.66, 5.52, 0.42],
            [2.82, 4.4, 0.42],
            [2.82, 2.9, 0.43],
            [2.98, 1.72, 0.5],
            [3.5, 1.24, 0.59],
            [4.2, 1.2, 0.6],
          ] as XYZ[]
        ).map(([far, y, r]): Spout["path"][number] => [Math.sin(a) * far, y, Math.cos(a) * far, r]),
      })),
    ],
  }),
  structure({
    id: "store",
    name: "Storage tank",
    place: "open",
    where: "open, level ground",
    scale: 2,
    front: 0,
    wide: 2.6,
    near: 6,
    girth: 0.9,
    heights: [0.5, 1.1],
    heave: 0.022,
    moving: { model: "hatch", at: [0, 1.745, -0.33], spin: 0 },
    bodies: [-0.42, 0, 0.42].map((x) => ({
      x,
      z: 0,
      r: [0.62, 0.62, 0.62, 0.6, 0.6, 0.66, 0.72, 0.74, 0.74, 0.74, 0.74, 0.74, 0.72, 0.7, 0.66, 0.6, 0.5, 0.36],
      top: 1.72,
    })),
    // a way in at either end, and one way out at the back
    spouts: [
      ...[1, -1].map((k) => ({
        path: (
          [
            [2.15, 1.7, 0.5],
            [2.75, 1.6, 0.55],
            [3.3, 1.27, 0.6],
            [4, 1.2, 0.6],
          ] as XYZ[]
        ).map(([x, y, r]): Spout["path"][number] => [x * k, y, 0, r]),
        out: [k, 0, 0] as XYZ,
      })),
      {
        path: [
          [0, 1.7, -1.55, 0.5],
          [0, 1.6, -2.15, 0.55],
          [0, 1.27, -2.7, 0.6],
          [0, 1.2, -3.4, 0.6],
        ],
        out: [0, 0, -1],
        role: "out",
      },
    ],
  }),
  structure({
    id: "teleporter",
    name: "Teleporter",
    place: "open",
    where: "open, level ground",
    scale: 1.25,
    front: Math.PI / 6,
    wide: 1.6,
    near: 5,
    heights: [0.5, 1.4],
    girth: 0.85,
    heave: 0.04,
    spouts: [1, -1].map((k) => ({
      path: (
        [
          [-0.86, 0.85, 0.4],
          [-1.1, 0.93, 0.47],
          [-1.55, 1.18, 0.595],
          [-1.95, 1.2, 0.6],
          [-2.4, 1.2, 0.6],
        ] as XYZ[]
      ).map(([x, y, r]): Spout["path"][number] => [x * k, y, 0, r]),
      out: [-k, 0, 0] as XYZ,
    })),
  }),
  structure({
    id: "station",
    name: "Space station",
    place: "open",
    where: "open, level ground",
    scale: 4,
    front: 0,
    wide: 7.6,
    near: 17,
    fresh: 7,
    heights: [0.2, 0.8, 1.4],
    heave: 0.006,
    bodies: [
      // steps that are deep enough to walk up
      { ...DECK, r: [1.6], top: 0.002 },
      { ...DECK, r: [1.475, 1.475, 1.385, 1.385], top: 0.25 },
      {
        ...DOCK,
        r: [
          0.6, 0.6, 0.6, 0.56, 0.5, 0.5, 0.5, 0.5, 0.5, 0.48, 0.44, 0.4, 0.36, 0.32, 0.28, 0.24, 0.2, 0.16, 0.1, 0.05,
        ],
        top: 3,
      },
    ],
    // two ways in to the dock, and one out for what a ship brings
    spouts: [
      { out: [-1, 0, 0] as XYZ, from: 1.7 },
      { out: [0, 0, 1] as XYZ, from: 1.5, role: "out" as const },
      { out: [0, 0, -1] as XYZ, from: 1.5 },
    ].map(({ out, from, role = "in" }: { out: XYZ; from: number; role?: Role }) => ({
      out,
      role,
      path: (
        [
          [from, 0.5],
          [from + 0.9, 0.58],
          [from + 1.8, 0.6],
        ] as const
      ).map(([far, r]): Spout["path"][number] => [DOCK.x * 4 + out[0] * far, 1.2, DOCK.z * 4 + out[2] * far, r]),
    })),
  }),
  structure({
    id: "solar",
    name: "Solar station",
    place: "orbit",
    where: "an orbit close to the sun",
    one: true,
    near: 45,
    scale: 4,
    front: 0,
    fresh: 6,
    girth: 2.5,
    heights: [-2, 0, 2],
    heave: 0,
    moving: { model: "projector", at: PROJECTOR, spin: 0 },
    hitboxes: SOLAR_HITBOXES,
  }),
];
