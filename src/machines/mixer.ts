// The mixing chamber: what its three pipes pour in lies in layers behind glass. Where two of them meet they turn into something
// new, one lump at a time, and that sinks.
import * as THREE from "three";
import { FOG, fog } from "../look/fog";
import { MIXER_ROOM } from "../balance";
import { asExtra, NOISE } from "../look/paint";
import { PEARL } from "../look/pearl";
import { GLINT, wetMaterial } from "../look/wet";
import { clamp, ease, lerp, TAU, vec } from "../math";
import { enliven, type LivePipe } from "../pipes/paint";
import { COLOURS, nameOf, noCounts, passes, type Resource } from "../resources";
import { hum, playAt } from "../sound";
import { Layers } from "./layers";
import { FULL, type Source, TAKES, type Tank } from "./machine";
import { Vat } from "./vat";

/** The sides that its input pipes come up on. */
export const MIXER_INLETS = [100, 180, 260].map((degrees) => (degrees / 360) * TAU);

// the inside of the glass, as modelled in art/models/mixer.py
const BOTTOM = 0.885;
/** how many lumps bring it up to its top; it can hold more than that */
const BRIM = 12;
const TOP = 2.17;
const bowl = (y: number) => 0.715 + 0.13 * (1 - ((y - 1.54) / 0.66) ** 2);
/** where the pipes pour in: how high, and how far from the middle */
const MOUTH = 2.42;
const POUR = 0.52;

/** how fast lumps climb the pipes (metres a second), and how hard they fall */
const RISE = 6.5;
const FALL = 7;
const MOST_DROPS = 40;
const HITS = 3;

const liquid = (layers: Layers) => {
  const uniforms = {
    level: { value: BOTTOM },
    chop: { value: 0.25 },
    dish: { value: 0.05 },
    time: { value: 0 },
    turn: { value: 0 },
    tilt: { value: new THREE.Vector2(0.05, 0.1) },
    /** where something fell in: x, z, how long ago, how hard */
    hits: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 9, 0)) },
    /** how busy it is making something, and the colour of that */
    mixing: { value: 0 },
    made: { value: new THREE.Color() },
    ...layers.uniforms,
  };
  const material = wetMaterial({
    key: "liquid",
    uniforms,
    declare: `attribute float top; uniform float level,chop,dish,time; uniform vec2 tilt; uniform vec4 hits[${HITS}]; varying vec4 vP; varying float vTop;
      float surf(vec2 q){ float h=dot(tilt,q)+dish*(dot(q,q)*1.6-.45)+chop*.040*(sin(q.x*8.+time*6.1)+sin(q.y*7.-time*5.3+1.)+.7*sin((q.x+q.y)*12.+time*8.7));
        for(int i=0;i<${HITS};i++){ float a=hits[i].z, d=length(q-hits[i].xy), w=d-a*.75; h+=hits[i].w*(.17*exp(-a*2.4)*cos(w*15.)*exp(-w*w*24.)*smoothstep(0.,.12,a)-.16*exp(-a*8.)*exp(-d*d*50.)); }
        return h; }
      float bowl(float y){ float t=(y-1.54)/.66; return .715+.13*(1.-t*t); }
      float lid(vec2 q){ return clamp(level+surf(q),${BOTTOM}+.02,${TOP}); }`,
    shape: `vec3 wetAt, objectNormal; { vec2 dir=position.xz, q=dir*.8; float y=lid(q);
      if(top<.5){ float e=y; y=mix(${BOTTOM},e,position.y); wetAt=vec3(dir.x*bowl(y),y,dir.y*bowl(y)); objectNormal=normalize(vec3(dir.x,(y-1.54)*.6,dir.y)); vP=vec4(wetAt,e-y); }
      else { const float s=.05; wetAt=vec3(dir.x*bowl(y),y,dir.y*bowl(y)); objectNormal=normalize(vec3(surf(q-vec2(s,0.))-surf(q+vec2(s,0.)),2.*s,surf(q-vec2(0.,s))-surf(q+vec2(0.,s)))); vP=vec4(wetAt,0.); }
      vTop=top; }`,
    head: `uniform vec3 made; uniform float turn,chop,time,mixing; varying vec4 vP; varying float vTop; ${Layers.head}`,
    colour: `{ bool disc=vTop>.5; float th=atan(vP.z,vP.x), r=length(vP.xz), a=th+turn-(disc?r*3.4:0.), ca=cos(a), sa=sin(a);
      vec3 q=disc?vec3(ca,sa,0.)*(.35+r*1.2)+vec3(0.,0.,r*1.6):vec3(ca*1.15,sa*1.15,vP.y*3.3+.35*sin(a*2.));
      q+=.75*(vec3(n3(q*1.7+time*.13),n3(q*1.7+9.),n3(q*1.7+17.))-.5);
      // which layer this is, with a seam that waves, more so while things mix
      float whole=vP.y+vP.w-${BOTTOM}, f=disc?1.:(vP.y-${BOTTOM})/max(whole,.01);
      f+=disc?0.:((.012+.02*chop+.025*mixing)*sin(a*4.+time*1.7)+(.02+.05*mixing)*(n3(vec3(ca*3.,sa*3.,time*.6))-.5))*smoothstep(0.,.2,1.-f);
      int k=layerAt(f); float seam=seamAt(f)*whole, shade=n3(q*vec3(2.1,2.1,3.1)+3.);
      vec3 c=hueAt(k,q)*(1.-.17*smoothstep(.44,.39,shade)+.16*smoothstep(.60,.65,shade));
      if(!disc) c*=1.-.5*smoothstep(.016,.007,seam);
      vec3 foam=mix(c,vec3(1.,.98,.94),.62); float lace=n3(vec3(ca*4.,sa*4.,time*.5+vP.y*6.));
      if(disc) c=mix(c,foam,max(smoothstep(.70-.20*chop,.74-.20*chop,n3(q*3.6+time*.2)),smoothstep(.70,.73,r+.05*lace)));
      else { c=mix(c,foam,1.-smoothstep(0.,.012,vP.w-.018-(.02+.05*chop)*lace));
        // what has just been made shows where the layers meet, and sinks
        c=mix(c,sheen(made,.46+.6*n3(q*2.6+50.)),mixing*step(.5,float(k))*smoothstep(.60,.63,n3(q*vec3(3.4,3.4,2.6)+vec3(0.,0.,time*.8))+.24*smoothstep(.13,0.,seam)-.17));
        // rising bubbles
        vec2 g=vec2((th+turn*.4)/6.28318*34., vP.y*8.-time*1.5); vec2 id=vec2(mod(floor(g.x),34.),floor(g.y)); float w=h3(vec3(id,3.)); vec2 o=fract(g)-.5-.22*vec2(h3(vec3(id,5.))-.5,h3(vec3(id,8.))-.5); float d=length(o), R=.10+.16*h3(vec3(id,1.));
        if(w<.07+.30*chop){ float ring=smoothstep(R,R-.03,d)*(1.-.75*smoothstep(R-.06,R-.10,d)); c=mix(c,foam,ring*smoothstep(.02,.06,vP.w)); } }
      diffuseColor.rgb=c; }`,
    shine: `if(vTop>.5){ ${GLINT(0.35, 0.955, 0.975)} }`,
  });
  return { material, uniforms };
};

const glass = new THREE.ShaderMaterial({
  uniforms: fog,
  transparent: true,
  depthWrite: false,
  vertexShader:
    "varying vec3 n,v,p; void main(){ p=position; vec4 q=modelViewMatrix*vec4(position,1.); v=-q.xyz; n=normalMatrix*normal; gl_Position=projectionMatrix*q; }",
  fragmentShader: `varying vec3 n,v,p; ${NOISE} ${FOG}
    float stroke(float x,float a,float b,float y,float lo,float hi){ float w=.03*(n3(vec3(x*9.,y*22.,1.))-.5), z=.10*(n3(vec3(x*40.,y*2.,5.))-.5); return smoothstep(a-.01,a+.01,x+w)*smoothstep(b+.01,b-.01,x+w)*smoothstep(lo-.02,lo+.02,y+z)*smoothstep(hi+.02,hi-.02,y+z); }
    void main(){ vec3 N=normalize(n), E=normalize(v), side=normalize(cross(vec3(0.,1.,0.),E)); float f=1.-abs(dot(N,E)), x=dot(N,side);
      float s=stroke(x,-.66,-.46,p.y,1.12,2.0)+.8*stroke(x,-.38,-.32,p.y,1.45,2.04)+.45*stroke(x,.68,.77,p.y,1.05,1.7);
      vec3 c=mix(vec3(.45,.78,.88),vec3(1.,.98,.93),clamp(s*2.,0.,1.)); float a=.05+.42*smoothstep(.45,.85,f)+.50*s, ink=smoothstep(.80,.90,f+.05*n3(p*9.)); gl_FragColor=vec4(mix(c,vec3(.02,.03,.07),ink*.85),mix(min(a,.8),.85,ink)*clearTo(-v));
      #include <colorspace_fragment>
    }`,
});

/** The body of the liquid as rows and columns; the shader gives it its shape. `top` is 1 on its surface and 0 on its side. */
function vesselGeometry() {
  const around = 56;
  const rows = 12;
  const position: number[] = [];
  const top: number[] = [];
  const index: number[] = [];
  for (const isTop of [0, 1]) {
    const base = top.length;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= around; i++) {
        const a = (i / around) * TAU;
        const r = isTop ? 1 - j / rows : 1;
        position.push(Math.cos(a) * r, isTop ? 1 : j / rows, Math.sin(a) * r);
        top.push(isTop);
        if (i === around || j === rows) continue;
        const k = base + j * (around + 1) + i;
        const next = k + around + 1;
        index.push(k, next, k + 1, next, next + 1, k + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(position.length), 3));
  geometry.setAttribute("top", new THREE.Float32BufferAttribute(top, 1));
  geometry.setIndex(index);
  return geometry;
}
function glassGeometry() {
  const outline = Array.from({ length: 13 }, (_, i) => {
    const y = lerp(0.88, 2.2, i / 12);
    return new THREE.Vector2(bowl(y) + 0.025, y);
  });
  return new THREE.LatheGeometry(outline, 48);
}

/** Adds the liquid and the glass to the painted model, with something in it for its picture on the build circle. */
export function fitMixer(model: THREE.Object3D) {
  const layers = new Layers();
  layers.set({ ...noCounts(), obsidian: 1, magma: 1, ore: 1 });
  const { material, uniforms } = liquid(layers);
  uniforms.level.value = 1.72;
  const body = asExtra(new THREE.Mesh(vesselGeometry(), material), "liquid");
  body.name = "liquid";
  body.receiveShadow = true;
  body.frustumCulled = false;
  const pane = new THREE.Mesh(glassGeometry(), glass);
  pane.renderOrder = 4;
  model.add(body, pane);
}

/** Something in the air: a lump that falls in, or a drop that splashes up. */
interface Drop {
  /** which resource it is, when it is a whole lump of it */
  lump?: Resource;
  colour: THREE.Color;
  at: THREE.Vector3;
  velocity: THREE.Vector3;
  r: number;
  landed?: boolean;
}

export class Mixer implements Tank, Source {
  eaten = 0;
  readonly sieves = { in: new Set<Resource>(), out: new Set<Resource>() };
  readonly space = MIXER_ROOM;
  isOpen = false;
  hasSent = false;
  private readonly vat = new Vat(this.sieves.out);
  private readonly layers = new Layers();
  private rising: { resource: Resource; input: number; s: number; age: number }[] = [];
  private drops: Drop[] = [];
  private time = 0;
  /** 1 when something just fell in; the stirrer runs faster for a while */
  private busy = 0;
  private chop = 0;
  private spin = 0.3;
  private level = BOTTOM;
  private readonly tilt = new THREE.Vector2();
  private readonly push = new THREE.Vector2();
  private hits = 0;
  private readonly body;
  private readonly uniforms;
  private readonly stirrer;
  private readonly risers: { live: LivePipe; length: number }[];
  private readonly blobs;

  constructor(private readonly model: THREE.Object3D) {
    this.body = model.getObjectByName("liquid") as THREE.Mesh;
    const { material, uniforms } = liquid(this.layers);
    this.body.material = material;
    this.uniforms = uniforms;
    this.stirrer = model.getObjectByName("stirrer")!;
    const inlets = model.children.filter((o) => o.userData.inlet !== undefined) as THREE.Mesh[];
    this.risers = inlets.map(enliven);
    const paint = wetMaterial({
      key: "drops",
      head: PEARL,
      shine: `outgoingLight+=sheen(diffuseColor.rgb,dot(normal,normalize(vec3(-.45,.75,.62))))-diffuseColor.rgb; ${GLINT(0.4, 0.94, 0.96)}`,
    });
    this.blobs = asExtra(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), paint, MOST_DROPS), "liquid");
    this.blobs.frustumCulled = false;
    for (let i = 0; i < MOST_DROPS; i++) this.blobs.setColorAt(i, WHITE);
    model.add(this.blobs);
  }

  get counts() {
    return this.vat.counts;
  }
  /** What is in the pipes on its side, or falling in. */
  get arriving() {
    return [...this.rising.map(({ resource }) => resource), ...this.drops.flatMap(({ lump }) => lump ?? [])];
  }
  get making() {
    return this.vat.recipe;
  }
  get progress() {
    return this.vat.progress;
  }
  offers() {
    return this.vat.offers();
  }
  /** The fuller, the faster. */
  get every() {
    return lerp(2.2, 0.6, clamp((this.vat.total - 1) / 5, 0, 1));
  }
  draw(resource: Resource) {
    this.counts[resource]--;
    this.hasSent = true;
    this.push.y += 0.5;
    this.chop = Math.min(1, this.chop + 0.06);
  }
  wants(resource: Resource, coming: Resource[]) {
    return this.roomFor(resource, coming) ? TAKES : FULL;
  }
  roomFor(resource: Resource, coming: Resource[]) {
    return this.vat.roomFor(resource, [...this.arriving, ...coming]);
  }
  handle(resource: Resource, by: number) {
    this.counts[resource] += by;
    if (by > 0) this.busy = 1;
    this.shake(1);
    playAt("splash", this.body.getWorldPosition(vec()));
  }
  take(resource: Resource, input: number) {
    this.eaten++;
    this.rising.push({ resource, input, s: this.risers[input]!.length, age: 0 });
  }
  get words() {
    const { total, missing } = this.vat;
    if (!total) return this.eaten ? "Empty" : "Connect ore";
    if (this.making) return `Making ${nameOf(this.making.makes).toLowerCase()}`;
    if (total >= MIXER_ROOM) return this.hasSent ? "Full. What is in it has nowhere to go" : "Full. Connect its output";
    if (missing.length) {
      const names = missing.map((r) => `${this.counts[r] ? "more " : ""}${nameOf(r).toLowerCase()}`).join(" or ");
      const isShut = missing.every((resource) => !passes(this.sieves.in, resource));
      return isShut ? `Takes no ${names.replace("more ", "")} from pipes` : `Waiting for ${names}`;
    }
    return `${total} of ${MIXER_ROOM}`;
  }
  shake(strength: number) {
    const a = Math.random() * TAU;
    this.push.x += Math.cos(a) * strength;
    this.push.y += Math.sin(a) * strength;
    this.chop = Math.min(1, this.chop + strength * 0.3);
  }

  private splash({ at, colour }: Drop) {
    const { hits } = this.uniforms;
    this.busy = 1;
    this.chop = Math.min(1, this.chop + 0.42);
    hits.value[this.hits++ % HITS]!.set(at.x, at.z, 0, 1);
    const far = Math.hypot(at.x, at.z) || 1;
    this.push.x -= (at.x / far) * 1.5;
    this.push.y -= (at.z / far) * 1.5;
    for (let i = 0; i < 9 && this.drops.length < MOST_DROPS - 2; i++) {
      const a = Math.random() * TAU;
      const speed = 0.35 + Math.random() * 0.5;
      this.drops.push({
        colour,
        at: vec(at.x, this.level + 0.05, at.z),
        velocity: vec(Math.cos(a) * speed - at.x * 0.5, 1.5 + Math.random() * 1.3, Math.sin(a) * speed - at.z * 0.5),
        r: 0.028 + Math.random() * 0.035,
      });
    }
    playAt("splash", this.body.getWorldPosition(vec()));
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.pour(dt);
    this.fall(dt);
    this.mix(dt);
    // the liquid leans on a spring, and calms down when nothing comes in
    this.push.addScaledVector(this.tilt, -46 * dt).multiplyScalar(Math.exp(-dt * 1.5));
    this.tilt.addScaledVector(this.push, dt).clampLength(0, 0.34);
    this.busy *= Math.exp(-dt / 5);
    this.chop *= Math.exp(-dt * 0.75);
    const { total } = this.vat;
    const isEmpty = !total;
    const wanted = isEmpty ? BOTTOM : BOTTOM + 0.1 + 1.02 * Math.min(1, total / BRIM) ** 0.85;
    this.level += (wanted - this.level) * ease(3.2, dt);
    this.spin = lerp(
      this.spin,
      isEmpty ? 0.3 : 1.1 + 3.6 * Math.max(this.busy, this.uniforms.mixing.value),
      ease(2, dt),
    );
    this.stirrer.userData.spin = this.spin;

    const { turn, level, time, tilt, chop, dish, hits } = this.uniforms;
    this.layers.update(this.counts, dt);
    turn.value += this.spin * 0.42 * dt;
    level.value = this.level;
    time.value = this.time;
    tilt.value.copy(this.tilt);
    chop.value = 0.1 + 0.9 * this.chop;
    dish.value = 0.16 * this.busy * clamp((this.level - BOTTOM) * 3, 0, 1);
    for (const hit of hits.value) hit.z += dt;

    const isNear = this.model.getWorldPosition(vec()).distanceTo(eye) < 260;
    this.body.visible = isNear && this.level > BOTTOM + 0.03;
    this.blobs.visible = isNear;
    this.blobs.count = this.drops.length;
    this.drops.forEach(({ at, velocity, r, colour }, i) => {
      const stretch = clamp(-velocity.y * 0.12, 0, 0.5);
      const thin = r * (1 - stretch * 0.5);
      this.blobs.setMatrixAt(i, MATRIX.makeScale(thin, r * (1 + stretch), thin).setPosition(at));
      this.blobs.setColorAt(i, colour);
    });
    this.blobs.instanceMatrix.needsUpdate = this.blobs.instanceColor!.needsUpdate = true;
  }
  /** Some lumps become one of something else. */
  private mix(dt: number) {
    const { mixing, made } = this.uniforms;
    const { making: recipe } = this;
    if (recipe) made.value.copy(COLOURS[recipe.makes]);
    mixing.value += ((recipe ? 1 : 0) - mixing.value) * ease(recipe ? 6 : 2.5, dt);
    hum("mixer", this.body.getWorldPosition(vec()), mixing.value, 30);
    if (!this.vat.mix(dt)) return;
    this.shake(0.5);
    playAt("gulp", this.body.getWorldPosition(vec()), 0.6);
  }
  /** Up the pipes on the outside, and over the edge. */
  private pour(dt: number) {
    for (const { live } of this.risers) live.clear();
    this.rising = this.rising.filter((lump) => {
      const { resource, input } = lump;
      const colour = COLOURS[resource];
      lump.age += dt;
      lump.s -= RISE * dt;
      if (lump.s > -0.3) {
        this.risers[input]!.live.show(lump.s, Math.min(1, lump.age * 6) * (lump.s < 0 ? 0.6 : 1), colour);
        return true;
      }
      const side = MIXER_INLETS[input]!;
      this.drops.push({
        lump: resource,
        colour,
        at: vec(Math.sin(side) * POUR, MOUTH, Math.cos(side) * POUR),
        velocity: vec(-Math.sin(side) * 0.25, -0.5, -Math.cos(side) * 0.25),
        r: 0.135,
      });
      return false;
    });
  }
  private fall(dt: number) {
    const surface = this.vat.total ? this.level : BOTTOM;
    for (const drop of [...this.drops]) {
      const { at, velocity } = drop;
      velocity.y -= FALL * dt;
      at.addScaledVector(velocity, dt);
      const far = Math.hypot(at.x, at.z);
      const wall = bowl(clamp(at.y, BOTTOM, TOP)) - 0.06;
      if (far > wall) {
        at.x *= wall / far;
        at.z *= wall / far;
        velocity.x *= -0.3;
        velocity.z *= -0.3;
      }
      if (at.y >= surface || velocity.y >= 0) continue;
      drop.landed = true;
      if (!drop.lump) continue;
      this.counts[drop.lump]++;
      this.splash(drop);
    }
    this.drops = this.drops.filter((drop) => !drop.landed);
  }
}
const MATRIX = new THREE.Matrix4();
const WHITE = new THREE.Color(1, 1, 1);
