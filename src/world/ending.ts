// What happens once the Dyson sphere has shut: nothing at all for a while, then the universe filters run harder than they were
// made for, the fog tears open where they stand, and the sky behind it lights everything.
import * as THREE from "three";
import { ease, smoothstep, TAU, vec } from "../math";

/** how many seconds of the song have played when the last hexagon shuts */
const SHUTS = 8.7;
/** Seconds after the last hexagon shut. The song that starts at the lever opens wide when the fog tears, and has its loudest
 * moment at the swell. */
const WHIRR = { from: 6, to: 15.4 };
const TEAR = { from: 15.4, each: 1.8, seconds: 40 };
const DAWN = { from: 18, to: 56 };
const SWELL = 63.3;
/** how wide a tear gets, as an angle: past the other side of the sky, because its edge is ragged */
const WHOLE = TAU * 0.86;
/** the way to where the sky is brightest, which happens to be right across from the sun, and what light comes from it */
export const SKYLIGHT = {
  way: vec(0.62, -0.43, -0.66).normalize(),
  colour: new THREE.Color("#ffc0b4"),
  around: new THREE.Color("#b49cec").multiplyScalar(1.6),
};

export class Ending {
  /** seconds since the last hexagon shut, or null before that */
  since: number | null = null;
  /** how hard the filters run, from 0 to 1 */
  drive = 0;

  /** `song` is how many seconds of it have played, if it plays: on a slow computer this has to catch up with it. */
  update(dt: number, isShut: boolean, song: number | null) {
    // opening the sphere again ends the dark, but what the filters have begun goes on
    if (isShut || (this.since ?? 0) > TEAR.from) this.since = (this.since ?? 0) + dt;
    else this.since = null;
    if (this.since !== null && song !== null)
      this.since += THREE.MathUtils.clamp(song - SHUTS - this.since, -dt / 2, dt * 2);
    const now = this.since ?? 0;
    const wanted = smoothstep(now, WHIRR.from, WHIRR.to) * (1 - 0.8 * smoothstep(now, SWELL, SWELL + 8));
    this.drive += (wanted - this.drive) * ease(4, dt);
  }
  /** How much light comes from the sky, from 0 to 1. */
  get dawn() {
    const now = this.since ?? 0;
    return 0.8 * smoothstep(now, DAWN.from, DAWN.to) + 0.2 * smoothstep(now, SWELL - 1.2, SWELL);
  }
  /** How much brighter the sky is than usual, for a moment. */
  get swell() {
    const now = (this.since ?? 0) - SWELL;
    return smoothstep(now, -1.2, 0) * Math.exp(-Math.max(0, now) / 9);
  }
  /** How gray everything still is, from 1 to 0. */
  get gloom() {
    return 1 - smoothstep(this.since ?? 0, TEAR.from + 3, DAWN.to);
  }
  /** Whether there is any fog left. */
  get isClear() {
    return (this.since ?? 0) > TEAR.from + TEAR.each * 3 + TEAR.seconds;
  }
  /** How far the fog has torn open around one of the filters, as an angle. */
  tear(i: number) {
    const k = ((this.since ?? 0) - TEAR.from - i * TEAR.each) / TEAR.seconds;
    // it gives way suddenly, holds, and then goes faster and faster
    return k <= 0 ? 0 : (0.05 * (1 - Math.exp(-k * 30)) + 0.95 * Math.min(1, k) ** 2.8) * WHOLE;
  }
}
