// Keeps lumps of resources, and shows them in layers that slosh behind a window. The storage chest has one, and so does the carrier.
import * as THREE from "three";
import { asExtra } from "../look/paint";
import { wetMaterial } from "../look/wet";
import { clamp, ease } from "../math";
import { noCounts, type Resource, RESOURCES, sum } from "../resources";
import { Layers } from "./layers";

// the window, as modelled in art/models/store.py: its middle, half its width and height, and the round body it lies on
const MIDDLE = 0.93;
const HALF_WIDTH = 0.5;
const HALF_HEIGHT = 0.215;
const AXIS = 0.9;
const ROUND = 0.692;

const liquid = (layers: Layers) => {
  const uniforms = {
    level: { value: 0 },
    chop: { value: 0.2 },
    time: { value: 0 },
    tilt: { value: 0.08 },
    ...layers.uniforms,
  };
  const material = wetMaterial({
    key: "layers",
    uniforms,
    declare: "varying vec3 vP;",
    shape: "vec3 objectNormal=normal, wetAt=position; vP=position;",
    head: `uniform float level,chop,time,tilt; varying vec3 vP; ${Layers.head}`,
    colour: `{ float x=vP.x, y=(vP.y-${MIDDLE}+${HALF_HEIGHT})/${2 * HALF_HEIGHT}, pane=length(vec2(max(abs(x)-${(HALF_WIDTH - HALF_HEIGHT).toFixed(3)},0.),vP.y-${MIDDLE}))-${HALF_HEIGHT}; if(pane>.03) discard;
      float s=level+tilt*x*1.6+chop*(.055*sin(x*9.+time*5.6)+.035*sin(x*17.-time*7.7)); vec3 c; float n=n3(vec3(x*5.+time*.12,y*4.,time*.2));
      if(y>s||level<.005){ c=mix(vec3(.030,.018,.050),vec3(.075,.050,.110),smoothstep(.35,.62,n3(vec3(x*7.,y*3.,2.)))); }
      else { float f=y/max(s,.01)+.05*sin(x*7.+time*1.3)*(.4+chop)+.07*(n-.5); c=hueAt(layerAt(f),vec3(x*4.-time*.12,y*2.4,4.+time*.05));
        float shade=n3(vec3(x*8.-time*.25,y*7.,4.)); c*=1.-.15*smoothstep(.42,.37,shade)+.15*smoothstep(.60,.66,shade); c*=1.-.45*smoothstep(.035,.015,seamAt(f)*s);
        c=mix(c,mix(c,vec3(1.,.98,.94),.6),1.-smoothstep(.035,.055,s-y-.03*n));
        vec2 g=vec2(x*17.,y*5.-time*.9), id=floor(g); vec2 o=fract(g)-.5; float R=.12+.14*h3(vec3(id,1.)), d=length(o*vec2(1.,1.1)); if(h3(vec3(id,3.))<.10+.3*chop) c=mix(c,vec3(1.,.98,.94),.5*smoothstep(R,R-.04,d)*(1.-.75*smoothstep(R-.07,R-.12,d))*step(y+.12,s)); }
      diffuseColor.rgb=c*(1.-.45*smoothstep(-.05,.01,pane)); }`,
    // two painted strokes of light on the glass
    shine: `float g=vP.x-(vP.y-${MIDDLE})*.55, b=n3(vec3(vP.x*30.,vP.y*8.,1.))*.02; outgoingLight+=vec3(.75,.92,1.)*.30*(smoothstep(.055,.045,abs(g+.27)+b)+.8*smoothstep(.018,.010,abs(g+.17)+b*.5))*smoothstep(${(HALF_HEIGHT * 0.93).toFixed(3)},${(HALF_HEIGHT * 0.8).toFixed(3)},abs(vP.y-${MIDDLE}));`,
  });
  return { material, uniforms };
};

function paneGeometry(flat?: number) {
  const geometry = new THREE.PlaneGeometry(2 * HALF_WIDTH + 0.06, 2 * HALF_HEIGHT + 0.06, 24, 8);
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) {
    const y = position!.getY(i) + MIDDLE;
    const z = flat ?? Math.sqrt(ROUND ** 2 - (y - AXIS) ** 2);
    position!.setXYZ(i, position!.getX(i), y, z);
    if (flat === undefined) normal!.setXYZ(i, 0, (y - AXIS) / ROUND, z / ROUND);
  }
  return geometry;
}

/** The window, with something behind it for its picture on the build circle. It is as round as the storage chest, unless you say
 * how far out it lies flat. */
export function holdWindow(flat?: number) {
  const layers = new Layers();
  layers.set({ ...noCounts(), obsidian: 1, magma: 1, ore: 1 });
  const { material, uniforms } = liquid(layers);
  uniforms.level.value = 0.72;
  const pane = asExtra(new THREE.Mesh(paneGeometry(flat), material), "liquid");
  pane.name = "window";
  pane.receiveShadow = true;
  return pane;
}

export class Hold {
  readonly counts = noCounts();
  private readonly layers = new Layers();
  private time = 0;
  private level = 0;
  private tilt = 0;
  private push = 0;
  private chop = 0;
  private readonly uniforms;

  /** Its windows are somewhere in `model`. */
  constructor(
    model: THREE.Object3D,
    /** how many lumps it holds */
    private readonly space: number,
  ) {
    const { material, uniforms } = liquid(this.layers);
    this.uniforms = uniforms;
    model.traverse((o) => {
      if (o.name === "window") (o as THREE.Mesh).material = material;
    });
  }

  get count() {
    return sum(this.counts);
  }
  /** `push` is which way it sloshes, from -1 to 1. */
  add(resource: Resource, push: number) {
    this.counts[resource]++;
    this.push += push;
    this.chop = Math.min(1, this.chop + 0.5);
  }
  /** Takes out a lump, of what there is most unless you say of what. */
  take(push: number, resource = RESOURCES.reduce((a, b) => (this.counts[b] > this.counts[a] ? b : a))) {
    if (!this.counts[resource]) return null;
    this.counts[resource]--;
    this.push += push;
    return resource;
  }
  shake(strength: number) {
    this.push += Math.random() < 0.5 ? -strength : strength;
    this.chop = Math.min(1, this.chop + strength * 0.3);
  }

  update(dt: number, isNear: boolean) {
    this.time += dt;
    this.push = (this.push - this.tilt * 34 * dt) * Math.exp(-dt * 1.2);
    this.tilt = clamp(this.tilt + this.push * dt, -0.3, 0.3);
    this.chop *= Math.exp(-dt * 0.8);
    const wanted = this.count ? 0.1 + 0.84 * Math.sqrt(Math.min(1, this.count / this.space)) : 0;
    this.level += (wanted - this.level) * ease(3, dt);
    if (!isNear) return;

    const { level, time, tilt, chop } = this.uniforms;
    level.value = this.level;
    time.value = this.time;
    tilt.value = this.tilt;
    chop.value = 0.12 + 0.88 * this.chop;
    this.layers.update(this.counts, dt);
  }
}
