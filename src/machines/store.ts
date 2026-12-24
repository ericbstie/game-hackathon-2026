// The storage tank: keeps everything that is piped into it, in layers behind a window.
import * as THREE from "three";
import { asExtra } from "../look/paint";
import { wetMaterial } from "../look/wet";
import { clamp, ease, lerp, vec } from "../math";
import { type Amounts, blend, PURE, type Resource, type Stuff } from "../resources";
import { playAt } from "../sound";
import { FULL, type Machine, TAKES } from "./machine";

/** lumps it holds */
export const SPACE = 240;
/** How things settle, from the bottom up. */
const DEPTHS = [
  "obsidian",
  "obsidian+crystal",
  "crystal",
  "obsidian+crystal+steam",
  "obsidian+steam",
  "crystal+steam",
  "steam",
];

// the window, as modelled in art/models/store.py: its middle, half its width and height, and the round body it lies on
const MIDDLE = 0.93;
const HALF_WIDTH = 0.5;
const HALF_HEIGHT = 0.215;
const AXIS = 0.9;
const ROUND = 0.692;

const layers = () => {
  const uniforms = {
    level: { value: 0 },
    chop: { value: 0.2 },
    time: { value: 0 },
    tilt: { value: 0.08 },
    /** where each layer ends, as a part of the whole, and its colour */
    cuts: { value: DEPTHS.map(() => 9) },
    hues: { value: DEPTHS.map(() => new THREE.Color()) },
  };
  const n = DEPTHS.length;
  const material = wetMaterial({
    key: "layers",
    uniforms,
    declare: "varying vec3 vP;",
    shape: "vec3 objectNormal=normal, wetAt=position; vP=position;",
    head: `uniform float level,chop,time,tilt,cuts[${n}]; uniform vec3 hues[${n}]; varying vec3 vP;`,
    colour: `{ float x=vP.x, y=(vP.y-${MIDDLE}+${HALF_HEIGHT})/${2 * HALF_HEIGHT}, pane=length(vec2(max(abs(x)-${(HALF_WIDTH - HALF_HEIGHT).toFixed(3)},0.),vP.y-${MIDDLE}))-${HALF_HEIGHT}; if(pane>.03) discard;
      float s=level+tilt*x*1.6+chop*(.055*sin(x*9.+time*5.6)+.035*sin(x*17.-time*7.7)); vec3 c; float n=n3(vec3(x*5.+time*.12,y*4.,time*.2));
      if(y>s||level<.005){ c=mix(vec3(.030,.018,.050),vec3(.075,.050,.110),smoothstep(.35,.62,n3(vec3(x*7.,y*3.,2.)))); }
      else { float f=y/max(s,.01)+.05*sin(x*7.+time*1.3)*(.4+chop)+.07*(n-.5); int k=0; for(int i=0;i<${n - 1};i++) if(f>cuts[i]) k=i+1; c=hues[k];
        float shade=n3(vec3(x*8.-time*.25,y*7.,4.)); c*=1.-.15*smoothstep(.42,.37,shade)+.15*smoothstep(.60,.66,shade);
        c=mix(c,mix(c,vec3(1.,.98,.94),.6),1.-smoothstep(.035,.055,s-y-.03*n));
        vec2 g=vec2(x*17.,y*5.-time*.9), id=floor(g); vec2 o=fract(g)-.5; float R=.12+.14*h3(vec3(id,1.)), d=length(o*vec2(1.,1.1)); if(h3(vec3(id,3.))<.10+.3*chop) c=mix(c,vec3(1.,.98,.94),.5*smoothstep(R,R-.04,d)*(1.-.75*smoothstep(R-.07,R-.12,d))*step(y+.12,s)); }
      diffuseColor.rgb=c*(1.-.45*smoothstep(-.05,.01,pane)); }`,
    // two painted strokes of light on the glass
    shine: `float g=vP.x-(vP.y-${MIDDLE})*.55, b=n3(vec3(vP.x*30.,vP.y*8.,1.))*.02; outgoingLight+=vec3(.75,.92,1.)*.30*(smoothstep(.055,.045,abs(g+.27)+b)+.8*smoothstep(.018,.010,abs(g+.17)+b*.5))*smoothstep(${(HALF_HEIGHT * 0.93).toFixed(3)},${(HALF_HEIGHT * 0.8).toFixed(3)},abs(vP.y-${MIDDLE}));`,
  });
  return { material, uniforms };
};

function paneGeometry() {
  const geometry = new THREE.PlaneGeometry(2 * HALF_WIDTH + 0.06, 2 * HALF_HEIGHT + 0.06, 24, 8);
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const y = position!.getY(i) + MIDDLE;
    const z = Math.sqrt(ROUND ** 2 - (y - AXIS) ** 2);
    position!.setXYZ(i, position!.getX(i), y, z);
    normal!.setXYZ(i, 0, (y - AXIS) / ROUND, z / ROUND);
  }
  return geometry;
}

/** Adds the window to the painted model, with something behind it for its picture on the build circle. */
export function fitStore(model: THREE.Object3D) {
  const { material, uniforms } = layers();
  uniforms.level.value = 0.72;
  PURE.forEach((colour, i) => {
    uniforms.cuts.value[i] = [0.4, 0.7, 9][i]!;
    uniforms.hues.value[i]!.copy(colour);
  });
  const pane = asExtra(new THREE.Mesh(paneGeometry(), material), "liquid");
  pane.name = "liquid";
  pane.receiveShadow = true;
  model.add(pane);
}

/** Everything with the same resources in it, and what is in it on average. */
export interface Stack {
  key: string;
  count: number;
  parts: Amounts;
  /** where its layer ends in the window */
  edge?: number;
}

export class Store implements Machine {
  readonly stacks = new Map<string, Stack>();
  /** nothing ever leaves it */
  eaten = 0;
  isOpen = false;
  private time = 0;
  private level = 0;
  private tilt = 0;
  private push = 0;
  private chop = 0;
  private lid = 0;
  private swing = 0;
  private readonly window;
  private readonly uniforms;
  private readonly hatch;

  constructor(private readonly model: THREE.Object3D) {
    this.window = model.getObjectByName("liquid") as THREE.Mesh;
    const { material, uniforms } = layers();
    this.window.material = material;
    this.uniforms = uniforms;
    this.hatch = model.getObjectByName("hatch")!;
  }

  wants(coming: number) {
    return this.eaten + coming < SPACE ? TAKES : FULL;
  }
  take({ key, parts }: Stuff, input: number) {
    const stack = this.stacks.get(key) ?? { key, count: 0, parts: {} };
    this.stacks.set(key, stack);
    for (const [resource, share] of Object.entries(parts) as [Resource, number][])
      stack.parts[resource] = ((stack.parts[resource] ?? 0) * stack.count + share) / (stack.count + 1);
    stack.count++;
    this.eaten++;
    this.push += input ? 0.9 : -0.9;
    this.chop = Math.min(1, this.chop + 0.5);
    playAt("splash", this.window.getWorldPosition(vec()), 0.6);
  }
  shake(strength: number) {
    this.push += Math.random() < 0.5 ? -strength : strength;
    this.chop = Math.min(1, this.chop + strength * 0.3);
  }
  get words() {
    if (this.eaten >= SPACE) return "Full";
    return this.eaten ? `${this.eaten} of ${SPACE}` : "Empty for now";
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.swing = (this.swing + ((this.isOpen ? 1 : 0) - this.lid) * 90 * dt) * Math.exp(-dt * 9);
    this.lid += this.swing * dt;
    if (this.lid < 0) {
      this.lid = 0;
      this.swing *= -0.25;
    }
    this.hatch.rotation.x = -1.95 * this.lid;
    this.push = (this.push - this.tilt * 34 * dt) * Math.exp(-dt * 1.2);
    this.tilt = clamp(this.tilt + this.push * dt, -0.3, 0.3);
    this.chop *= Math.exp(-dt * 0.8);
    const wanted = this.eaten ? 0.1 + 0.84 * Math.sqrt(this.eaten / SPACE) : 0;
    this.level += (wanted - this.level) * ease(3, dt);
    if (this.model.getWorldPosition(vec()).distanceTo(eye) > 260) return;

    const { level, time, tilt, chop, cuts, hues } = this.uniforms;
    level.value = this.level;
    time.value = this.time;
    tilt.value = this.tilt;
    chop.value = 0.12 + 0.88 * this.chop;
    // every stack gets a little of the window, so a thin one still shows; the rest is shared by amount
    const stacks = DEPTHS.flatMap((key) => this.stacks.get(key) ?? []);
    let sum = 0;
    stacks.forEach((stack, i) => {
      sum += 0.5 / stacks.length + (0.5 * stack.count) / this.eaten;
      stack.edge = lerp(stack.edge ?? sum, sum, ease(3, dt));
      cuts.value[i] = i === stacks.length - 1 ? 9 : stack.edge;
      hues.value[i]!.copy(blend(stack.parts).colour);
    });
  }
}
