// How the things in a tank lie on top of each other: one layer for each, that grows and shrinks with how much there is.
import { ease } from "../math";
import { COLOURS, type Counts, RESOURCES, sum } from "../resources";

const LAYERS = RESOURCES.length;

export class Layers {
  /** the part of the whole that each one takes */
  private readonly shares = RESOURCES.map(() => 0);
  readonly uniforms = {
    /** where each layer ends, as a part of the whole; out of reach for whatever has nothing above or below it */
    cuts: { value: RESOURCES.map(() => 9) },
    hues: { value: RESOURCES.map((resource) => COLOURS[resource]) },
  };
  static readonly head = `uniform float cuts[${LAYERS}]; uniform vec3 hues[${LAYERS}];
    int layerAt(float f){ int k=0; for(int i=0;i<${LAYERS - 1};i++) if(f>cuts[i]) k=i+1; return k; }
    float seamAt(float f){ float d=9.; for(int i=0;i<${LAYERS - 1};i++) d=min(d,abs(f-cuts[i])); return d; }`;

  update(counts: Counts, dt: number) {
    const total = sum(counts);
    if (!total) return;
    // everything gets a little of the room, so a thin one still shows; the rest is shared by amount
    const kinds = RESOURCES.filter((resource) => counts[resource]).length;
    let edge = 0;
    RESOURCES.forEach((resource, i) => {
      const count = counts[resource];
      const share = count ? 0.4 / kinds + (0.6 * count) / total : 0;
      this.shares[i]! += (share - this.shares[i]!) * ease(4, dt);
      edge += this.shares[i]!;
      this.uniforms.cuts.value[i] = edge < 0.01 ? -9 : edge > 0.99 ? 9 : edge;
    });
  }
  /** Shows this at once, instead of growing towards it. */
  set(counts: Counts) {
    this.update(counts, 1e6);
  }
}
