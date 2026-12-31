// Makes every sound of the game and puts them after each other in assets/sound/effects.mp3, with an index of where each one is.
// Needs ffmpeg.
import { makeEffects } from "./sounds/effects";
import { makeLoops } from "./sounds/loops";
import { RATE, type Signal } from "./sounds/signal";

/** silence between two sounds, and what a loop runs on at both ends, because an mp3 can shift by a few hundredths */
const GAP = 0.08;
/** how loud the loudest sample of each is in the file, so that quiet ones keep their detail */
const PEAK = 0.7;

const parts: Signal[] = [];
let length = 0;
const add = (signal: Signal) => {
  parts.push(signal);
  length += signal.length;
};
/** Returns where it is, how long it takes, both in seconds, and how much louder it is there than it should be. */
function put(signal: Signal, isLoop = false) {
  const gap = Math.round(GAP * RATE);
  const peak = signal.reduce((most, x) => Math.max(most, Math.abs(x)), 0) / PEAK;
  const loud = signal.map((x) => x / peak);
  add(isLoop ? loud.slice(-gap) : new Float32Array(gap));
  const from = length / RATE;
  add(loud);
  if (isLoop) add(loud.slice(0, gap));
  return [from, signal.length / RATE, peak].map((x) => Number(x.toFixed(5)));
}
const made = {
  effects: Object.fromEntries([...makeEffects()].map(([name, takes]) => [name, takes.map((take) => put(take))])),
  loops: Object.fromEntries([...makeLoops()].map(([name, signal]) => [name, put(signal, true)])),
};
add(new Float32Array(RATE * GAP));

const folder = `${import.meta.dir}/../assets/sound`;
await Bun.write(`${folder}/effects.json`, JSON.stringify(made));
const all = new Float32Array(length);
let at = 0;
for (const part of parts) {
  all.set(part, at);
  at += part.length;
}
const { exitCode, stderr } = Bun.spawnSync(
  `ffmpeg -v error -y -f f32le -ar ${RATE} -ac 1 -i - -b:a 80k ${folder}/effects.mp3`.split(" "),
  { stdin: all },
);
if (exitCode) throw new Error(stderr.toString());
console.log(`${parts.length} sounds, ${Math.round(length / RATE)} seconds`);
