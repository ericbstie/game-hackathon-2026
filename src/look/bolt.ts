// Lightning that froze to glass, with a charge trapped inside: it shoots up and down along the middle, out into every
// branch and back, and crackles wherever it stops.
import * as THREE from "three";
import { TAU, vec, type XYZ } from "../math";
import { SUN } from "../world/sun";
import { daylight, DAYLIGHT } from "./daylight";
import { FOG, fog } from "./fog";
import { lookThrough, seen } from "./glass";
import { asExtra, inkMaterial, NOISE } from "./paint";

/** A straight piece with six sides, in metres from the foot of the bolt. */
export interface Piece {
  from: XYZ;
  to: XYZ;
  /** how far its corners are from its middle at both ends */
  r: [number, number];
  /** whether a coil fits around it */
  slot?: boolean;
}
export interface Bolt {
  mesh: THREE.Object3D;
  /** The light in it is drawn to the middle of this piece. */
  pull(piece: number): void;
}

const SIDES = 6;
/** how many pulls can be seen at once */
const PULLS = 3;

/** Lightning in four flat colours, for `t` from 0 to 1. */
export const LEMON = /* glsl */ `
vec3 lemon(float t){ vec3 c=mix(vec3(.80,.30,.045),vec3(1.,.66,.035),smoothstep(.20,.26,t));
  c=mix(c,vec3(1.,.90,.17),smoothstep(.44,.50,t)); return mix(c,vec3(1.,1.,.76),smoothstep(.72,.78,t)); }`;

/** A jagged line with a corner every `size` metres, which is another one every tick. */
export const JAG = /* glsl */ `
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx)*2.-1.; }
vec3 corners(float s, float size, float tick, float who){ float i=floor(s/size); return mix(h33(vec3(i,tick,who)),h33(vec3(i+1.,tick,who)),fract(s/size)); }
vec3 jag(float s, float tick, float who){ return .72*corners(s,.85,tick,who)+.34*corners(s+7.,.27,tick,who+5.); }`;

const time = { value: 0 };
/** Call once a frame. */
export function updateBolts(now: number) {
  time.value = now;
}

const VERTEX = /* glsl */ `
attribute vec3 from, to, across; attribute vec4 edges, run;
varying vec3 at, eye, vFrom, vTo, vAcross, out_, seenAt; varying vec4 vEdges, vRun; varying float day; ${DAYLIGHT}
void main(){ at=position; seenAt=(modelViewMatrix*vec4(position,1.)).xyz; out_=normal; vFrom=from; vTo=to; vAcross=across; vEdges=edges; vRun=run; day=dayAt(modelViewMatrix[3].xyz);
  eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz; gl_Position=projectionMatrix*(modelViewMatrix*vec4(position,1.)); }`;

const FRAGMENT = /* glsl */ `
uniform float time, reach, own; uniform vec2 pulls[${PULLS}]; uniform vec3 sun; uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix; uniform sampler2D behind;
varying vec3 at, eye, vFrom, vTo, vAcross, out_, seenAt; varying vec4 vEdges, vRun; varying float day;
${NOISE} ${LEMON} ${JAG} ${DAYLIGHT} ${FOG}
float dice(float a, float b){ return h33(vec3(a,b,own)).x*.5+.5; }

// how much charge there is this far along the bolt, for the one of this number
float charge(float s, float who, out float tick){
  float every=2.3+.9*dice(who,1.), t=time/every+dice(who,2.)*9., k=fract(t), i=floor(t);
  // from one end to the other, and never as far twice
  float a=mod(i,2.)<.5?.20*dice(who,i):.30+.70*dice(who,i), b=mod(i,2.)<.5?.30+.70*dice(who,i+1.):.20*dice(who,i+1.);
  float go=smoothstep(.0,.42,k), head=mix(a,b,go)*reach, way=sign(b-a), behind=(head-s)*way;
  float trail=mix(1.1,6.5,sin(3.1416*clamp(k/.42,0.,1.)));
  tick=floor(time*17.+who*3.);
  float flicker=.55+.45*dice(tick,who+4.), rest=1.-smoothstep(.42,.95,k)*(1.-.7*step(.62,dice(floor(time*9.),who+7.)));
  return (behind>0.?exp(-behind/trail):exp(behind/.35))*flicker*rest; }
// what is drawn to a coil from both sides
float pulled(float s){ float all=0.;
  for(int i=0;i<${PULLS};i++){ float age=(time-pulls[i].y)/.75; if(age<0.||age>1.6) continue;
    float far=abs(s-pulls[i].x), front=9.*pow(max(1.-age,0.),1.6);
    all+=1.5*exp(-abs(far-front)*1.4)*smoothstep(0.,.15,age)*smoothstep(1.6,1.,age); }
  return all; }

void main(){
  vec3 way=vTo-vFrom; float size=length(way); way/=size; vec3 v=normalize(at-eye), n=normalize(out_);
  float r=mix(vRun.z,vRun.w,clamp(dot(at-vFrom,way)/size,0.,1.)), pixel=length(at-eye)*.0011;
  float stroke=n3(vec3(dot(at,vAcross)*9.,dot(at,way)*1.6,dot(at,cross(way,vAcross))*9.)), grain=n3(at*vec3(5.,3.,5.)+7.);
  vec3 m=normalize(n+.10*(stroke-.5)), d=refract(v,m,1./1.22);

  // through the glass to the side at the back
  vec3 side=normalize(vAcross), other=cross(way,side), p=at-vFrom; float inner=r*.866, back=1e3, next=1e3; vec3 there=n;
  for(int i=0;i<${SIDES};i++){ float a=(float(i)+.5)*1.0472; vec3 g=cos(a)*side+sin(a)*other; float w=dot(g,d);
    if(w>1e-3){ float t=(inner-dot(p,g))/w; if(t<back){ next=back; back=t; there=g; } else next=min(next,t); } }
  back=max(back,0.); vec3 exit=p+d*back; float seam=(next-back)*length(cross(there,d));

  // where it passes the middle, and the charge that jumps about there
  vec3 cross_=cross(d,way); float thin=max(length(cross_),.05); cross_/=thin; float off=dot(p,cross_), b=dot(d,way);
  float s=clamp(dot(p+d*(b*dot(p,way)-dot(p,d))/max(1.-b*b,.02),way),-.3,size+.3), run=vRun.x+s;
  float room=r*.62, core=0., halo=0., near=0., lit=0.;
  for(int i=0;i<3;i++){ float tick, e=charge(run,float(i),tick); lit+=charge(vRun.x+dot(at-vFrom,way),float(i),tick); if(e<.015) continue;
    float far=abs(off-dot(jag(run,tick,float(i)),cross_)*room), wide=max(.020+.042*e*min(r*2.,1.),pixel*1.3);
    core+=smoothstep(wide*1.5,wide*.7,far)*min(1.,e*2.2); halo+=e*exp(-far/(.05+.13*r)); }
  float drawn=pulled(run), tick=floor(time*21.); lit+=drawn;
  if(drawn>.02) for(int i=0;i<2;i++){ float far=abs(off-dot(jag(run,tick,9.+float(i)),cross_)*room), wide=max(.045,pixel); core+=smoothstep(wide*1.5,wide*.7,far)*min(1.,drawn*1.6); halo+=drawn*exp(-far/(.08+.15*r)); }
  // static that never quite goes out, a short piece at a time
  { float cell=floor(run/1.7), now=floor(time*6.+dice(cell,3.)*6.), on=step(.74,dice(cell,now))*smoothstep(0.,.25,fract(run/1.7))*smoothstep(1.,.75,fract(run/1.7));
    float far=abs(off-dot(jag(run,now,3.),cross_)*r*.8), wide=max(.011,pixel*.8); core+=.75*on*smoothstep(wide*1.6,wide*.6,far); halo+=.22*on*exp(-far/.09); lit+=.10*on; }

  // what is behind it, bent by both sides
  vec3 leaves=refract(d,-there,1.22); if(dot(leaves,leaves)<.5) leaves=reflect(d,there);
  vec4 q=projectionMatrix*modelViewMatrix*vec4(exit+leaves*5.,1.); vec2 seen=clamp(q.xy/max(q.w,.1)*.5+.5,.002,.998);
  vec3 through=pow(textureLod(behind,seen,0.).rgb,vec3(2.2));
  // the sides have flat colours: violet away from the sun, and pale lemon towards it
  vec3 toSun=normalize(sun*mat3(modelMatrix)); float facing=clamp(-dot(m,v),0.,1.), rim=pow(1.-facing,2.);
  float light=.5+.5*dot(n,toSun)+.34*(stroke-.5)+.16*(grain-.5), deep=.5-.5*dot(there,toSun)+.40*(n3(exit*vec3(3.,1.2,3.)+3.)-.5);
  vec3 tint=mix(vec3(.56,.50,.98),vec3(.92,.86,1.),smoothstep(.34,.40,deep)); tint=mix(tint,vec3(1.,.93,.56),smoothstep(.62,.68,deep));
  vec3 film=mix(vec3(.10,.05,.24),vec3(.36,.24,.52),smoothstep(.36,.42,light)); film=mix(film,vec3(1.,.72,.26),smoothstep(.64,.70,light)); film=mix(film,vec3(1.,.95,.66),smoothstep(.88,.92,light));
  vec3 glass=through*tint*.80+film*(.16+.62*rim)+tint*vec3(.07,.055,.075)*day;
  glass=mix(glass,vec3(1.,.88,.52),(1.-smoothstep(.02*r,.05*r+pixel,seam))*.40*mix(.2,1.,day));
  // its edges are bright
  float edge=min(min(vEdges.x,vEdges.y),min(vEdges.z,vEdges.w)), wide=max(.022*(.5+1.2*grain)*(.4+.6*min(r,1.)),pixel);
  float line=1.-smoothstep(wide*.6,wide*1.2,edge); glass=mix(glass,vec3(1.,.97,.74),line*.9*mix(.3,1.,day));
  glass=mix(glass,vec3(1.3,1.25,1.1),smoothstep(.93,.97,dot(reflect(v,m),toSun))*day);

  // the light of the charge fills the glass around it
  float full=1.-exp(-halo*1.25), glow=1.-exp(-lit*1.5), from=smoothstep(12.,70.,length(at-eye)); vec3 c=glass*(1.-.6*full)*(1.-.35*glow);
  c+=lemon(.24+.40*glow+.40*(stroke-.5)+.25*rim)*(glow*(.30+.55*rim+.6*line)+.03+.20*from+.12*rim);
  c+=lemon(.18+.62*full)*full*.80;
  // so thin that there is nothing to see inside
  float twig=smoothstep(.20,.07,r); c=mix(c,lemon(.42+.35*glow+.3*(light-.5))*(.72+.4*glow),twig*.8);
  c=mix(c,vec3(1.3,1.26,.98),min(core,1.)); gl_FragColor=vec4(fogged(c,c*.8,.3,seenAt),1.);
  #include <colorspace_fragment>
}`;

/** Every point of the bolt, with what the light needs to know about the piece it is on. Pieces that go on into each other
 * share their corners. */
function boltGeometry(pieces: Piece[]) {
  const key = (p: XYZ) => p.map((x) => x.toFixed(2)).join();
  const starts = Map.groupBy(pieces.keys(), (i) => key(pieces[i]!.from));
  const ends = new Map(pieces.map(({ to }, i) => [key(to), i]));
  const ways = pieces.map(({ from, to }) => vec(...to).sub(vec(...from)));
  const sizes = ways.map((way) => way.length());
  for (const way of ways) way.normalize();
  /** the piece that this one runs on into: the thickest that starts there */
  const next = pieces.map(({ to, r }) => {
    const [i] = (starts.get(key(to)) ?? []).sort((a, b) => pieces[b]!.r[0] - pieces[a]!.r[0]);
    return i !== undefined && pieces[i]!.r[0] > r[1] * 0.75 ? i : undefined;
  });
  const before = new Map(next.flatMap((after, i) => (after === undefined ? [] : [[after, i] as const])));

  const runs: number[] = [];
  const frames: THREE.Vector3[] = [];
  const known = new Set<number>();
  const settle = (i: number) => {
    if (known.has(i)) return;
    known.add(i);
    const parent = ends.get(key(pieces[i]!.from));
    if (parent === undefined || parent === i) {
      runs[i] = 0;
      frames[i] = vec(1, 0, 0.01).cross(ways[i]!).normalize();
      return;
    }
    settle(parent);
    runs[i] = runs[parent]! + sizes[parent]!;
    frames[i] = frames[parent]!.clone()
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ways[parent]!, ways[i]!))
      .normalize();
  };
  for (const i of pieces.keys()) settle(i);

  /** The six corners around `at`, cut off along the plane between this piece and the one it runs on into. */
  const corners = (i: number, at: XYZ, r: number, beside?: number) => {
    const way = ways[i]!;
    const u = frames[i]!;
    const w = vec().crossVectors(way, u);
    const cut = beside === undefined ? way : vec().addVectors(way, ways[beside]!).normalize();
    return Array.from({ length: SIDES }, (_, k) => {
      const a = (k / SIDES) * TAU;
      const p = vec()
        .addScaledVector(u, Math.cos(a) * r)
        .addScaledVector(w, Math.sin(a) * r);
      return p.addScaledVector(way, -p.dot(cut) / Math.max(way.dot(cut), 0.4)).add(vec(...at));
    });
  };

  const lists = { position: 3, normal: 3, round: 3, from: 3, to: 3, across: 3, edges: 4, run: 4 };
  const values = Object.fromEntries(Object.keys(lists).map((name) => [name, []])) as unknown as Record<
    keyof typeof lists,
    number[]
  >;
  const index: number[] = [];
  let count = 0;
  for (const [i, { from, to, r }] of pieces.entries()) {
    const near = corners(i, from, r[0], before.get(i));
    const after = next[i];
    const isTip = after === undefined && !starts.has(key(to));
    const far = isTip
      ? Array.from({ length: SIDES }, () => vec(...to).addScaledVector(ways[i]!, r[1] * 2))
      : corners(i, to, r[1], after);
    for (let k = 0; k < SIDES; k++) {
      const j = (k + 1) % SIDES;
      const four = [near[k]!, near[j]!, far[j]!, far[k]!];
      const normal = vec().crossVectors(four[1]!.clone().sub(four[0]!), four[3]!.clone().sub(four[0]!)).normalize();
      const [low, high] = [four[0]!.distanceTo(four[1]!), four[3]!.distanceTo(four[2]!)];
      const long = (four[0]!.distanceTo(four[3]!) + four[1]!.distanceTo(four[2]!)) / 2;
      for (const [c, p] of four.entries()) {
        const isFar = c > 1;
        const isRight = c === 1 || c === 2;
        const wide = isFar ? high : low;
        values.position.push(...p);
        values.normal.push(...normal);
        values.round.push(
          ...p
            .clone()
            .sub(vec(...(isFar ? to : from)))
            .normalize(),
        );
        values.from.push(...from);
        values.to.push(...to);
        values.across.push(...frames[i]!);
        values.edges.push(isRight ? wide : 0, isRight ? 0 : wide, isFar ? long : 0, isFar ? (isTip ? 9 : 0) : long);
        values.run.push(runs[i]!, 0, ...r);
      }
      index.push(count, count + 1, count + 2, count, count + 2, count + 3);
      count += 4;
    }
  }
  const geometry = new THREE.BufferGeometry().setIndex(index);
  for (const [name, size] of Object.entries(lists))
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values[name as keyof typeof lists], size));
  /** how far it is from the foot to the middle of every piece */
  const middles = runs.map((run, i) => run + sizes[i]! / 2);
  return { geometry, middles, long: Math.max(...runs.map((run, i) => run + sizes[i]!)) };
}

const line = inkMaterial();
line.transparent = true;

/** The pieces can be in any order, as long as each one but the first starts where another ends. */
export function makeBolt(pieces: Piece[]): Bolt {
  const { geometry, middles, long } = boltGeometry(pieces);
  const pulls = Array.from({ length: PULLS }, () => new THREE.Vector2(0, -99));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...daylight,
      ...fog,
      time,
      reach: { value: long },
      own: { value: long + pieces.length },
      pulls: { value: pulls },
      sun: { value: SUN },
      behind: seen.behind,
    },
    transparent: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.onBeforeRender = (renderer) => lookThrough(renderer as THREE.WebGLRenderer);
  const around = geometry.clone();
  around.setAttribute("normal", geometry.getAttribute("round"));
  const ink = asExtra(new THREE.Mesh(around, line), "ink");
  mesh.renderOrder = 1;
  ink.renderOrder = 2;
  mesh.add(ink);
  let pulled = 0;
  return {
    mesh,
    pull: (piece) => void pulls[pulled++ % PULLS]!.set(middles[piece]!, time.value),
  };
}
