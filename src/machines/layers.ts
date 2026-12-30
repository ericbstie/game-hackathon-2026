// How the things in a tank lie on top of each other: one layer for each, that grows and shrinks with how much there is.
import { PEARL } from "../look/pearl";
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
  static readonly head = `${PEARL} uniform float cuts[${LAYERS}]; uniform vec3 hues[${LAYERS}];
    int layerAt(float f){ int k=0; for(int i=0;i<${LAYERS - 1};i++) if(f>cuts[i]) k=i+1; return k; }
    float seamAt(float f){ float d=9.; for(int i=0;i<${LAYERS - 1};i++) d=min(d,abs(f-cuts[i])); return d; }
    // what the thing in layer k looks like at q
    vec3 hueAt(int k, vec3 q){ vec3 c=hues[k]; float a=n3(q*3.6+20.), b=n3(q*vec3(7.,7.,9.)+40.);
      if(k==${RESOURCES.indexOf("magma")}){ // cracks of light, and crust that drifts on it
        c=mix(c,vec3(1.,.60,.10),1.-smoothstep(.035,.075,abs(a-.5))); return mix(c,vec3(.075,.018,.040),smoothstep(.63,.655,a+.10*(b-.5))); }
      if(k==${RESOURCES.indexOf("ore")}){ // splinters of glass, each in a colour of the rainbow
        vec3 split=.5+.5*cos(6.2832*(floor((a*2.6+b*.8)*11.)/11.+vec3(0.,.33,.67))); return mix(mix(c*.86,split,.62*smoothstep(.40,.46,b)),vec3(1.),smoothstep(.66,.69,b)); }
      if(k==${RESOURCES.indexOf("dense")}){ // blocks with lit edges, and streaks of light over some of them
        float deep=smoothstep(.50,.53,a), gloss=abs(fract(dot(q,vec3(.9,.7,.5))*1.1)-.5); c=mix(mix(c,c*.6,deep),vec3(.45,.86,1.),.75*deep*(1.-smoothstep(.05,.065,gloss)));
        return mix(c,vec3(.82,.96,1.),max(smoothstep(.69,.70,b),step(.47,b)*(1.-smoothstep(.012,.026,abs(n3(q*vec3(2.6,2.6,2.)+80.)-.5))))); }
      if(k==${RESOURCES.indexOf("obsidian")}) { // black, with ribbons of a pearly sheen that swell and run out
        float wide=.17*smoothstep(.32,.62,n3(q*vec3(1.7,1.7,1.3)+90.)), d=(n3(q*vec3(1.2,1.2,2.2)+60.)-.5)/max(wide,.012), far=abs(d)+9.*step(wide,.012);
        c=mix(c,vec3(.028,.015,.098),smoothstep(1.3,1.22,far)); c=mix(c,vec3(.115,.069,.305),smoothstep(1.,.93,far));
        return mix(c,pearl(d*.42+moved()),smoothstep(.76,.70,far)); }
      return mix(c,vec3(1.,.96,1.),.6*smoothstep(.56,.62,a)); }`;

  update(counts: Counts, dt: number) {
    const total = sum(counts);
    // everything gets a little of the room, so a thin one still shows; the rest is shared by amount
    const kinds = RESOURCES.filter((resource) => counts[resource]).length;
    RESOURCES.forEach((resource, i) => {
      const count = counts[resource];
      const share = count ? 0.4 / kinds + (0.6 * count) / total : 0;
      this.shares[i]! += (share - this.shares[i]!) * ease(4, dt);
    });
    const whole = this.shares.reduce((a, b) => a + b);
    if (!whole) return;
    let edge = 0;
    this.shares.forEach((share, i) => {
      edge += share / whole;
      this.uniforms.cuts.value[i] = edge < 0.01 ? -9 : edge > 0.99 ? 9 : edge;
    });
  }
  /** Shows this at once, instead of growing towards it. */
  set(counts: Counts) {
    this.update(counts, 1e6);
  }
}
