// Paint for pipes: it lets coloured lumps travel through, and makes a new pipe grow out of its start.
import * as THREE from "three";
import { inked, inkMaterial, paintMaterial } from "../look/paint";
import { PEARL } from "../look/pearl";
import { vec, Y } from "../math";
import { along, lineThrough } from "./line";
import { kit, RADIUS, Shape } from "./shape";
import type { Spout } from "../building/structures";

/** How many lumps can show in one pipe at a time. */
export const LUMPS = 40;
/** Long enough that no pipe is still growing. */
export const GROWN = 1e6;

const SWELL = /* glsl */ `
  attribute vec4 core, run; uniform vec2 lumps[${LUMPS}]; uniform vec3 tones[${LUMPS}]; uniform int count; uniform float grow; varying vec4 vGlow; float slope, born;
  vec3 swollen(){ float s=0.; slope=0.; vGlow=vec4(0.);
    for(int i=0;i<${LUMPS};i++){ if(i>=count) break; float d=(run.w-lumps[i].x)/.82, g=lumps[i].y*exp(-d*d); s+=g; slope-=2.44*d*g; vGlow+=vec4(tones[i],1.)*g; }
    s=min(s,1.4)*core.w; slope*=.17*core.w; vGlow*=core.w; float b=clamp((grow-run.w)/1.9,0.,1.); born=step(.0001,b);
    return position+core.xyz*(s*.34-exp(-6.5*b)*cos(10.*b)*step(b,.999)); }`;

function living(material: THREE.Material, uniforms: Record<string, THREE.IUniform>, isInk: boolean) {
  const first = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    first(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${SWELL}`);
    if (isInk) {
      // the pipe is in metres, so its ink line wanders five times as slowly as on a model
      shader.vertexShader = shader.vertexShader
        .replace("vec3 transformed=position+", "vec3 transformed=swollen()+born*")
        .replaceAll("position*8.", "position*1.6")
        .replaceAll("position*31.", "position*6.");
      return;
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <beginnormal_vertex>",
        "vec3 body=swollen(); vec3 objectNormal=normalize(normal-run.xyz*slope);",
      )
      .replace("#include <begin_vertex>", "vec3 transformed=body;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec4 vGlow; ${PEARL}`)
      .replace(
        "#include <opaque_fragment>",
        `{ float k=clamp(vGlow.a,0.,1.), l=dot(outgoingLight,vec3(.3,.5,.2)); vec3 c=sheen(vGlow.rgb/max(vGlow.a,.001),dot(normal,normalize(vec3(-.45,.75,.62))));
        k=smoothstep(.08,.75,k+(l-.5)*.22); outgoingLight=mix(outgoingLight,c*(.62+.62*l)+c*c*.25,k*.92); totalEmissiveRadiance+=c*.45*k; }
      #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => (isInk ? "pipe ink" : "pipe");
  return material;
}

/** A pipe that things can travel through. */
export class LivePipe {
  readonly mesh: THREE.Mesh;
  readonly ink: THREE.Object3D;
  private readonly lumps = Array.from({ length: LUMPS }, () => new THREE.Vector2());
  private readonly tones = Array.from({ length: LUMPS }, () => new THREE.Color());
  private readonly grow = { value: GROWN };
  private readonly count = { value: 0 };

  constructor(geometry: THREE.BufferGeometry) {
    const uniforms = { lumps: { value: this.lumps }, tones: { value: this.tones }, count: this.count, grow: this.grow };
    this.mesh = inked(
      geometry,
      living(paintMaterial(kit), uniforms, false),
      living(inkMaterial(kit.map), uniforms, true),
    );
    this.ink = this.mesh.children[0]!;
  }
  /** How many metres of it are there, while it is being laid. */
  get grown() {
    return this.grow.value;
  }
  set grown(metres: number) {
    this.grow.value = metres;
  }
  clear() {
    this.count.value = 0;
  }
  /** Shows something `at` metres along it. */
  show(at: number, size: number, colour: THREE.Color) {
    const { count } = this;
    if (count.value >= LUMPS) return;
    this.tones[count.value]!.copy(colour);
    this.lumps[count.value++]!.set(at, size);
  }
}

let still: [THREE.Material, THREE.Material] | undefined;
/** The same paint for pieces that nothing travels through. */
export function stillMesh(geometry: THREE.BufferGeometry) {
  still ??= [paintMaterial(kit), inkMaterial(kit.map)];
  return inked(geometry, ...still);
}

/** Makes a still pipe on a model one that things can travel through. */
export function enliven(still: THREE.Mesh) {
  const live = new LivePipe(still.geometry);
  live.mesh.position.copy(still.position);
  live.mesh.scale.copy(still.scale);
  still.parent!.add(live.mesh);
  still.removeFromParent();
  return { live, length: still.userData.length as number };
}

/** A pipe on a machine, as thick as its path says. With `out` it ends in a brass port that faces that way. */
export function spoutGeometry({ path, out }: Pick<Spout, "path"> & Partial<Pick<Spout, "out">>) {
  const curve = new THREE.CatmullRomCurve3(
    path.map(([x, y, z]) => vec(x, y, z)),
    false,
    "centripetal",
  );
  const line = lineThrough(curve.getPoints(40), () => Y);
  // it leaves the machine any way it likes, but it ends facing straight out
  const mouth = out && { at: line.frames[line.last]!.at, way: vec(...out), up: Y };
  if (mouth) line.frames[line.last]!.way.copy(mouth.way);
  const radius = (d: number) => {
    const x = (d / line.length) * (path.length - 1);
    const i = Math.min(Math.floor(x), path.length - 2);
    return THREE.MathUtils.lerp(path[i]![3], path[i + 1]![3], THREE.MathUtils.smoothstep(x - i, 0, 1));
  };
  const shape = new Shape(vec());
  const { joints, size } = shape.tube(line, { radius, seed: 2 });
  for (let j = 1; j < joints; j++) {
    const wide = radius(j * size) / RADIUS;
    shape.add("joint1", along(line, j * size), { d: j * size, wide, tall: wide });
  }
  if (mouth) for (const name of ["rim", "sleeve", "throat"] as const) shape.add(name, mouth);
  return { geometry: shape.keep(), length: line.length };
}
