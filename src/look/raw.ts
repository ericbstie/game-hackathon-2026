// Raw ore drawn out into a wire: a string of glass with six rough sides that splits light like the ore it came from, with
// the lightning that travels through it.
import * as THREE from "three";
import { loadCube } from "../assets";
import { TAU, vec } from "../math";
import { SUN } from "../world/sun";
import { daylight, DAYLIGHT, NIGHT_SKY } from "./daylight";
import { FOG, fog } from "./fog";
import { RAINBOW } from "./glass";
import { LEMON } from "./lemon";
import { asExtra, inkMaterial, NOISE } from "./paint";

const SIDES = 6;
/** how many lumps of light can be in it at once */
const BEADS = 8;

const VERTEX = /* glsl */ `
attribute vec3 core, way; attribute vec4 run; varying vec3 at, eye, vCore, vWay, out_, seenAt; varying vec4 vRun; varying float day; ${DAYLIGHT}
void main(){ at=position; out_=normal; vCore=core; vWay=way; vRun=run; day=dayAt(modelViewMatrix[3].xyz);
  eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz; vec4 seen=modelViewMatrix*vec4(position,1.); seenAt=seen.xyz; gl_Position=projectionMatrix*seen; }`;

const FRAGMENT = /* glsl */ `
uniform samplerCube sky; uniform vec3 sun, up; uniform vec2 beads[${BEADS}]; uniform mat4 modelMatrix; uniform float time, bare;
varying vec3 at, eye, vCore, vWay, out_, seenAt; varying vec4 vRun; varying float day; ${NOISE} ${RAINBOW} ${LEMON} ${DAYLIGHT} ${FOG}
float ring(float s, float at_, float wide){ return smoothstep(wide,wide*.45,abs(s-at_)); }
vec3 around(vec3 d){ vec3 w=normalize(mat3(modelMatrix)*d); vec3 c=textureLod(sky,w,0.).rgb*1.15*mix(${NIGHT_SKY},1.,day);
  c=mix(c,vec3(.50,.49,.60)*mix(.05,1.,day),smoothstep(.02,-.10,dot(d,up))*.8); float s=dot(w,sun);
  return c+day*(3.2*smoothstep(.91,.97,s)+2.2*ring(s,.66,.05)+1.5*ring(s,.28,.05)+1.8*ring(s,-.12,.05)+1.2*ring(s,-.55,.06)); }
void main(){ if(vRun.x<bare) discard;
  vec3 way=normalize(vWay), v=normalize(at-eye), n=normalize(out_); float r=vRun.z, run=vRun.x, pixel=length(at-eye)*.0011;
  float stroke=n3(vec3(run*9.,vRun.w*3.,1.))-.5; vec3 m=normalize(n+.16*stroke*way), o=at-vCore; o-=way*dot(o,way);
  vec3 light=vec3(0.), all=vec3(0.);
  for(int k=0;k<6;k++){ float t=(float(k)+.5+stroke)/6.; vec3 colour=rainbow(clamp(t,0.,1.)); all+=colour;
    float glass=mix(1.14,1.58,t); vec3 d=refract(v,m,1./glass), p=d-way*dot(d,way);
    // through to the other side, which is just as rough
    float a=max(dot(p,p),1e-4), b=dot(o,p), far=(-b+sqrt(max(b*b-a*(dot(o,o)-r*r),0.)))/a; vec3 q=o+p*far, there=normalize(q);
    float turn=floor(run*2.6+vRun.w*.5); there=normalize(there+.45*(vec3(h3(vec3(turn,1.,vRun.w)),h3(vec3(turn,2.,vRun.w)),h3(vec3(turn,3.,vRun.w)))-.5));
    vec3 e=refract(d,-there,glass); if(dot(e,e)<.5) e=reflect(d,there); light+=colour*around(e); }
  light/=all; float grey=dot(light,vec3(.3,.55,.15)); light=max(mix(vec3(grey),light,2.3),0.);
  float facing=clamp(-dot(m,v),0.,1.); light=mix(light,around(reflect(v,m)),.05+.65*pow(1.-facing,3.));
  float hue=dot(m,vec3(.7,1.1,.4))*1.3+run*.45+dot(v,vec3(.9,.5,.7))*1.7; light*=mix(vec3(1.),(.5+.5*cos(6.2832*(hue-vec3(0.,.33,.67))))*1.7,.55);
  float most=max(light.r,max(light.g,light.b)); light*=mix(1.,1.2/max(1.2,most),.7);
  float edge=min(vRun.y,fwidth(vRun.y)*40.), wide=max(r*.10,pixel); light=mix(light,vec3(1.,.98,.92)*mix(.12,1.,day),smoothstep(wide*1.2,wide*.6,edge)*.75);
  // lightning on its way
  float charge=0.; for(int i=0;i<${BEADS};i++){ float d=run-beads[i].x; charge+=beads[i].y*exp(-abs(d)*(d>0.?7.:1.7)); }
  float full=1.-exp(-charge*1.7), thread=smoothstep(.36,.16,abs(dot(cross(v,way),o)/r/max(length(cross(v,way)),.1)-.35*(n3(vec3(run*7.,floor(time*18.),2.))*2.-1.)));
  light=mix(light,lemon(.18+.62*full+.3*stroke)*1.15,full*.85); light=mix(light,vec3(1.3,1.26,.98),thread*smoothstep(.12,.5,charge));
  gl_FragColor=vec4(fogged(light,light*(.35+.65*full),.15,seenAt),1.);
  #include <colorspace_fragment>
}`;

const time = { value: 0 };
const NONE = Array.from({ length: BEADS }, () => new THREE.Vector2(-99, 0));
let paint: THREE.ShaderMaterial;
let line: THREE.Material;
/** Call before making any. */
export async function loadRaw() {
  const sky = await loadCube("sky");
  if (paint) return;
  line = inkMaterial();
  paint = new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...daylight,
      ...fog,
      sky: { value: sky },
      sun: { value: SUN },
      up: { value: vec(0, 1, 0) },
      time,
      bare: { value: -1 },
      beads: { value: NONE },
    },
  });
}

/** A line of raw ore through these points. `thick` says how thick it is this far along it. `up` is where the sky is. */
export function makeRaw(
  points: THREE.Vector3[],
  thick: (far: number, long: number) => number,
  up = vec(0, 1, 0),
): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const { geometry, smooth, long } = drawn(points, thick);
  const material = up.y === 1 ? paint : own(paint);
  material.uniforms.up = { value: up };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.long = long;
  mesh.castShadow = true;
  return mesh.add(asExtra(new THREE.Mesh(smooth, line), "ink"));
}
/** A copy that still gets what everything shares. */
const own = ({ vertexShader, fragmentShader, uniforms }: THREE.ShaderMaterial) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...uniforms } });
/** The lightning in one line of raw ore. */
export class Beads {
  readonly long: number;
  private readonly beads = Array.from({ length: BEADS }, () => new THREE.Vector2(-99, 0));
  private readonly bare = { value: -1 };
  private readonly ink;

  constructor(private readonly mesh: ReturnType<typeof makeRaw>) {
    this.long = mesh.userData.long;
    this.ink = mesh.children[0]!;
    mesh.material = own(mesh.material);
    Object.assign(mesh.material.uniforms, { beads: { value: this.beads }, bare: this.bare });
  }
  /** Shows some this far along it. */
  show(i: number, far: number, power: number) {
    this.beads[i]?.set(far, power);
  }
  /** Leaves out the first part of it, for a line that is still growing towards its start. */
  grow(from: number) {
    this.bare.value = from;
    this.mesh.visible = from < this.long;
    this.ink.visible = from <= 0;
  }
  dispose() {
    this.mesh.material.dispose();
  }
}
export const updateRaw = (now: number) => void (time.value = now);

const random = (i: number, k: number) => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);

/** A tube with six flat sides that are never quite even, as if it was knapped. */
function drawn(points: THREE.Vector3[], thick: (far: number, long: number) => number) {
  const ways = points.map((_, i) =>
    points[Math.min(i + 1, points.length - 1)]!.clone()
      .sub(points[Math.max(i - 1, 0)]!)
      .normalize(),
  );
  const runs = [0];
  for (let i = 1; i < points.length; i++) runs.push(runs[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  const long = runs.at(-1)!;
  let side = vec(ways[0]!.y, ways[0]!.z, ways[0]!.x).cross(ways[0]!).normalize();
  const rings = points.map((point, i) => {
    if (i) side = side.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ways[i - 1]!, ways[i]!));
    const other = vec().crossVectors(ways[i]!, side);
    const r = thick(runs[i]!, long);
    return Array.from({ length: SIDES + 1 }, (_, k) => {
      const a = ((k + 0.42 * (random(i, k % SIDES) - 0.5)) / SIDES) * TAU + 0.25 * Math.sin(i * 0.7);
      const wide = r * (0.86 + 0.28 * random(i + 90, k % SIDES));
      return point
        .clone()
        .addScaledVector(side, Math.cos(a) * wide)
        .addScaledVector(other, Math.sin(a) * wide);
    });
  });
  const lists: Record<string, number[]> = { position: [], normal: [], core: [], way: [], run: [], round: [] };
  const index: number[] = [];
  for (let i = 1; i < points.length; i++) {
    for (let k = 0; k < SIDES; k++) {
      const [a, b, c, d] = [rings[i - 1]![k]!, rings[i - 1]![k + 1]!, rings[i]![k + 1]!, rings[i]![k]!];
      for (const [p, q, r, from] of [
        [a, b, c, [i - 1, i - 1, i]],
        [a, c, d, [i - 1, i, i]],
      ] as const) {
        const normal = vec().crossVectors(q.clone().sub(p), r.clone().sub(p)).normalize();
        const first = lists.position!.length / 3;
        for (const [j, corner] of [p, q, r].entries()) {
          const ring = from[j]!;
          const point = points[ring]!;
          lists.position!.push(...corner);
          lists.normal!.push(...normal);
          lists.core!.push(...point);
          lists.way!.push(...ways[ring]!);
          lists.round!.push(...corner.clone().sub(point).normalize());
          // how far it is from the long edge of its side
          const isLeft = corner === a || corner === d;
          const across = a.distanceTo(b);
          lists.run!.push(runs[ring]!, isLeft ? 0 : across, thick(runs[ring]!, long), i * SIDES + k);
        }
        index.push(first, first + 1, first + 2);
      }
    }
  }
  const attribute = (name: string) => new THREE.Float32BufferAttribute(lists[name]!, name === "run" ? 4 : 3);
  const geometry = new THREE.BufferGeometry().setIndex(index);
  for (const name of ["position", "normal", "core", "way", "run"]) geometry.setAttribute(name, attribute(name));
  const smooth = new THREE.BufferGeometry().setIndex(index);
  smooth.setAttribute("position", geometry.getAttribute("position")).setAttribute("normal", attribute("round"));
  return { geometry, smooth, long };
}
