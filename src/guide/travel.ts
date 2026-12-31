// What to do first when the next thing is somewhere else: get into your spaceship, fly there, land and get out.
import type { Game } from "../game";
import { REACH } from "../ships/spaceship";
import type { Planet } from "../world/planet";
import type { Line, Thing } from "./lines";

/** from here on it is easier to let your spaceship come to you, in metres */
const LOST = 130;
/** this high above the ground you can already land, and this high you are on your way to somewhere, in metres */
const LOW = 60;
const HIGH = 120;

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
  if (flies) return thing === player.near && player.high < LOW ? { words: "Hold [C] to land" } : null;
  if (isElsewhere) return { words: `Fly to ${at.file.label}`, about: thing };
  if (craft.isLanded) return { words: "Press [E] to get out" };
  return at ? { words: "Land close to it with [C]", about: thing } : null;
}
