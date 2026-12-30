import * as THREE from "three";
import { brushDab } from "../look/paint";
import { vec } from "../math";

const KINDS = {
  volcano: { puffs: 24, rise: 46, size: 11, pace: 0.03, colour: "#d8a8a8", high: 0.5 },
  geyser: { puffs: 8, rise: 5, size: 1.8, pace: 0.18, colour: "#f4f0ff", high: 0.4 },
};
const WIND = vec(0.7, 0.1, 0.7);
let dab: THREE.Texture | undefined;

/** Smoke from a volcano, or steam from a geyser. */
export class Smoke {
  readonly group = new THREE.Group();
  /** where it comes out, and how thick it is there */
  foot = vec();
  size: number;
  private readonly kind;
  private readonly puffs;

  constructor(
    kind: keyof typeof KINDS,
    private readonly mouth: THREE.Vector3,
    private readonly up: THREE.Vector3,
  ) {
    this.kind = KINDS[kind];
    this.size = this.kind.size;
    this.reset();
    dab ??= brushDab(["#ffffff", "#e4d4e4", "#c4b4cc", "#fff4e8"], 0.34);
    this.puffs = Array.from({ length: this.kind.puffs }, (_, i) => {
      const puff = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: dab!, color: this.kind.colour, transparent: true, depthWrite: false }),
      );
      puff.renderOrder = 4;
      this.group.add(puff);
      return { puff, phase: i / this.kind.puffs };
    });
  }
  /** Lets it leave through something else, such as a chimney. */
  redirect(foot: THREE.Vector3, size: number) {
    this.foot.copy(foot);
    this.size = size;
  }
  reset() {
    this.foot.copy(this.mouth).addScaledVector(this.up, this.kind.high);
    this.size = this.kind.size;
  }
  update(time: number) {
    const { rise, pace } = this.kind;
    for (const { puff, phase } of this.puffs) {
      const age = (phase + time * pace) % 1;
      puff.position
        .copy(this.foot)
        .addScaledVector(this.up, age * rise)
        .addScaledVector(WIND, age * age * rise * 0.22 + Math.sin(age * 9 + phase * 20) * this.size * 0.12);
      puff.scale.setScalar(this.size * (0.35 + age));
      puff.material.opacity = Math.min(age * 6, 1) * (1 - age * age) * 0.75;
      puff.material.rotation = phase * 9 + age;
    }
  }
}
