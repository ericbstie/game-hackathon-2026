// What to do first when the next thing is somewhere else: get into your spaceship, fly there, land and get out.
import type { Game } from "../game";
import { REACH } from "../ships/spaceship";
import type { Planet } from "../world/planet";
import type { Line, Thing } from "./lines";

/** from here on it is easier to let your spaceship come to you, in metres */
const LOST = 130;
/** this high above the ground you leave the planet, and this high you are away from it, in metres */
const LEAVING = 60;
const HIGH = 120;
/** you walk to what is closer than this to where you landed, in metres */
const WALK = 60;
/** this far beside what you fly to you can come down, in metres */
const OVER = 16;
/** you head for something when it is within this angle of where you look */
const AHEAD = 0.3;

export const positionOf = (thing: Thing) =>
  "centre" in thing
    ? thing.centre
    : "lever" in thing
      ? thing.lever
      : "place" in thing
        ? thing.place.position
        : "schedule" in thing
          ? thing.model.position
          : thing.position;

const NAMES = { outcrop: "the ore deposit", volcano: "the volcano", geyser: "the geyser", bolt: "the lightning bolt" };
const nameOf = (thing: Thing) =>
  "structure" in thing ? `the ${thing.structure.name.toLowerCase()}` : "kind" in thing ? NAMES[thing.kind] : "it";

/** `thing` is what the line is about, and `at` the planet that this is on. */
export function firstOf(
  { flies }: Line,
  thing: Thing | undefined,
  at: Planet | undefined,
  { craft, player, camera }: Game,
): (Pick<Line, "words" | "takes"> & { about?: Thing }) | null {
  if (!craft) return null;
  const isElsewhere = !!at && (at !== player.near || player.high > HIGH);
  if (!craft.isIn) {
    if (!isElsewhere && !flies) return null;
    const far = craft.position.distanceTo(camera.position);
    if (far > LOST) return { words: "Press [B] and bring your spaceship here", takes: "spaceship" };
    return { words: far < REACH ? "Press [E] at your spaceship to get in" : "Go to your spaceship", about: craft };
  }
  const { high, near, did, position, look, up } = player;
  if (at === near && thing !== near && high > HIGH) return { words: "Hold [C] to go down", about: thing };
  if (flies) {
    if (craft.isLanded || !thing || !at) return null;
    const to = positionOf(thing);
    if (at !== near) {
      const isOnWay = high > LEAVING && to.clone().sub(position).angleTo(look) < AHEAD;
      return isOnWay && !did.rush ? { words: "Hold [Shift] to fly faster", about: thing } : null;
    }
    if (thing === near) return high < HIGH ? { words: "Hold [C] to land" } : null;
    return at.upAt(to).angleTo(up) * at.radius < OVER ? { words: "Hold [C] to land", about: thing } : null;
  }
  if (isElsewhere) return { words: `Fly to ${at.file.label}`, about: thing };
  if (craft.isLanded) {
    const isClose = !thing || positionOf(thing).distanceTo(position) < WALK;
    return isClose ? { words: "Press [E] to get out" } : { words: `Fly to ${nameOf(thing)}`, about: thing };
  }
  return at ? { words: "Land close to it with [C]", about: thing } : null;
}
