// What everything you hear goes through.
import type * as THREE from "three";
import { get } from "../assets";
import index from "../../assets/sound/effects.json";
import { clamp, vec } from "../math";

/** where a sound is in the file, how long it takes, in seconds, and how loud it should be */
type Piece = [from: number, seconds: number, volume: number];
export type Effect = keyof typeof index.effects;
export type Loop = keyof typeof index.loops;
export const EFFECTS = index.effects as Record<Effect, number[][]> as Record<Effect, Piece[]>;
const LOOPS = index.loops as Record<Loop, number[]> as Record<Loop, Piece>;

/** as loud as it gets before it is rounded off, so that a crowd of sounds never cracks */
const ROUND = 0.75;
/** the loudest that comes in */
const MOST = 4;

interface Output {
  context: AudioContext;
  master: GainNode;
  effects: GainNode;
  ambience: GainNode;
  music: GainNode;
}
export let output: Output | undefined;
/** every sound but the songs */
let sounds: AudioBuffer | undefined;
let isMuted = false;
let isAway = false;

const decode = async (path: string) =>
  new OfflineAudioContext(1, 1, 44100).decodeAudioData(await (await get(`sound/${path}.mp3`)).arrayBuffer());
/** A game without sound is still a game, so this never fails. */
export const loadSound = (path: string) => decode(path).catch((error) => void console.warn("No sound:", error));
export async function loadSounds() {
  sounds = await loadSound("effects");
}

/** Browsers only allow sound after a click or a key press: call this from one. */
export function unlockSound() {
  output ??= makeOutput();
  if (output.context.state === "suspended") void output.context.resume();
}
function makeOutput(): Output {
  const context = new AudioContext();
  const round = context.createWaveShaper();
  round.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i / 2048 - 1) * MOST;
    const over = Math.max(0, Math.abs(x) - ROUND);
    return Math.sign(x) * (Math.min(Math.abs(x), ROUND) + (1 - ROUND) * Math.tanh(over / (1 - ROUND)));
  });
  round.connect(context.destination);
  const gain = (to: AudioNode, volume = 1) => {
    const node = context.createGain();
    node.gain.value = volume;
    node.connect(to);
    return node;
  };
  const master = gain(gain(round, 1 / MOST), isMuted ? 0 : 1);
  document.addEventListener("visibilitychange", () => void (document.hidden ? context.suspend() : context.resume()));
  return {
    context,
    master,
    effects: gain(master),
    ambience: gain(master),
    music: gain(master),
  };
}
export const isOn = () => output?.context.state === "running";
export const glide = (param: AudioParam, to: number, seconds: number) =>
  param.setTargetAtTime(to, output!.context.currentTime, seconds);

function setMaster() {
  if (output) glide(output.master.gain, isMuted ? 0 : isAway ? 0.35 : 1, 0.05);
}
export function mute(on: boolean) {
  isMuted = on;
  setMaster();
}
/** Quieter while you are in the menu. */
export function stepAway(on: boolean) {
  if (on === isAway) return;
  isAway = on;
  setMaster();
}

const ear = vec();
const right = vec(1, 0, 0);
export function listenFrom({ position, matrixWorld }: THREE.Camera) {
  ear.copy(position);
  right.setFromMatrixColumn(matrixWorld, 0);
}
/** How loud something is from here, from 0 to 1, and how far to the right, from -1 to 1. */
export function hear(at: THREE.Vector3, reach = 45) {
  const way = vec().subVectors(at, ear);
  const far = way.length();
  // right beside you it comes from all around
  const side = far ? (way.dot(right) / far) * clamp(far / 6, 0, 1) : 0;
  return { near: clamp(1 - far / reach, 0, 1) ** 2, side: side * 0.75 };
}

export function start([from, seconds, volume]: Piece, { loud = 1, rate = 1, side = 0, dull = 20000 }) {
  if (!sounds || !output) return;
  const { context, effects } = output;
  const source = context.createBufferSource();
  source.buffer = sounds;
  source.playbackRate.value = rate;
  const gain = context.createGain();
  gain.gain.value = volume * loud;
  let last: AudioNode = source.connect(gain);
  if (dull < 12000) {
    const filter = context.createBiquadFilter();
    filter.frequency.value = dull;
    last = last.connect(filter);
  }
  if (side) {
    const pan = context.createStereoPanner();
    pan.pan.value = side;
    last = last.connect(pan);
  }
  last.connect(effects);
  source.start(0, from, seconds);
}

/** Glides along with something that is told every frame, and only when it changed enough to hear. */
function follow(param: AudioParam) {
  let last = param.value;
  return (to: number, seconds = 0.15) => {
    if (Math.abs(to - last) < 0.004 && (to || !last)) return;
    last = to;
    glide(param, to, seconds);
  };
}
/** A sound that goes on. Around you it is played twice, from different places in the loop, so that it is as wide as the world. */
export function makeLoop(name: Loop, isAround: boolean) {
  if (!sounds || !output) return;
  const { context, ambience } = output;
  const [from, seconds, volume] = LOOPS[name];
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.connect(ambience);
  const setLoud = follow(gain.gain);
  const voices = (isAround ? [-0.8, 0.8] : [0]).map((side) => {
    const source = context.createBufferSource();
    source.buffer = sounds!;
    source.loop = true;
    source.loopStart = from;
    source.loopEnd = from + seconds;
    const pan = context.createStereoPanner();
    pan.pan.value = side;
    source.connect(pan).connect(gain);
    source.start(0, from + Math.random() * seconds);
    return { setRate: follow(source.playbackRate), setSide: follow(pan.pan) };
  });
  return (loud: number, { side = 0, rate = 1, seconds = 0.15 } = {}) => {
    setLoud((volume * loud) / Math.sqrt(voices.length), seconds);
    for (const { setRate, setSide } of voices) {
      setRate(rate);
      if (!isAround) setSide(side);
    }
  };
}
