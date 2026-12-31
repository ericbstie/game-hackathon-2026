// The two songs: one that drifts by now and then, and one for the end.
import type { DysonSphere } from "../world/sphere";
import { glide, isOn, loadSound, output } from "./output";

/** Quietly in the background: this many seconds from one start to the next. The first time takes half of that. */
const DRIFTING = {
  song: "the-last-horizon",
  volume: 0.17,
  every: [180, 600],
} as const;
const FINALE = { song: "tracing-constellations", volume: 0.75 };
/** That song begins far quieter than it ends, so you would only hear half of it. This evens it out. */
const EVEN = { threshold: -36, knee: 10, ratio: 3, attack: 0.05, release: 1 };
/** what is left of everything else during the finale */
const HUSH = { effects: 0.6, ambience: 0.35 };
/** seconds in which one song makes room for the other */
const FADE = 1.2;

const pause = () => DRIFTING.every[0] + Math.random() * (DRIFTING.every[1] - DRIFTING.every[0]);

class Music {
  /** seconds until the song in the background starts again */
  wait = pause() / 2;
  private song: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private isFinale = false;
  private finale: ReturnType<typeof loadSound> | undefined;
  private began: number | null = null;

  /** how many seconds the song of the finale has played, or null when it doesn't */
  get since() {
    return this.isFinale && this.began !== null ? output!.context.currentTime - this.began : null;
  }

  update(dt: number, sphere: DysonSphere) {
    if (!isOn()) return;
    // it has to be there the moment you pull the lever
    if (sphere.share > 0.5) this.finale ??= loadSound(FINALE.song);
    if (this.isFinale || (this.wait -= dt) > 0) return;
    this.wait = pause();
    void loadSound(DRIFTING.song).then((buffer) => {
      if (buffer && !this.isFinale)
        this.play(buffer, DRIFTING.volume, new DynamicsCompressorNode(output!.context, EVEN));
    });
  }
  /** You pulled the lever of the Dyson sphere. */
  async finish() {
    if (this.isFinale || !isOn()) return;
    this.isFinale = true;
    this.hush(true);
    const buffer = await (this.finale ??= loadSound(FINALE.song));
    const end = () => {
      this.isFinale = false;
      this.began = null;
      this.finale = undefined;
      this.hush(false);
    };
    if (!buffer) return end();
    this.play(buffer, FINALE.volume, undefined, end);
    this.began = output!.context.currentTime;
  }
  private hush(on: boolean) {
    const { effects, ambience } = output!;
    glide(effects.gain, on ? HUSH.effects : 1, 2);
    glide(ambience.gain, on ? HUSH.ambience : 1, 2);
  }
  private play(buffer: AudioBuffer, volume: number, through?: AudioNode, onEnd = () => {}) {
    const { context, music } = output!;
    const before = this.song;
    if (before) {
      glide(before.gain.gain, 0, FADE);
      before.source.stop(context.currentTime + FADE * 6);
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    (through ? source.connect(through) : source).connect(gain).connect(music);
    const song = (this.song = { source, gain });
    source.onended = () => {
      if (this.song === song) this.song = null;
      onEnd();
    };
    source.start();
  }
}
export const music = new Music();
