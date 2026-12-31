// Sparks that jump from one place to another, and are somewhere else a moment later.
import * as THREE from "three";
import { vec } from "../math";
import { FOG, fog } from "./fog";
import { JAG, LEMON } from "./lemon";
import { asExtra } from "./paint";

/** how many straight pieces one is made of */
const PIECES = 22;

const VERTEX = /* glsl */ `
attribute vec2 place; attribute vec4 from, to, bow; uniform float time, broad; varying vec2 u; varying float power; varying vec3 seenAt;
${JAG}
vec3 along(float t){ float tick=floor(time*19.+to.w*7.), open=sqrt(max(4.*t*(1.-t),0.));
  return mix(from.xyz,to.xyz,t)+bow.xyz*open*open+(.8*corners(t,.17,tick,to.w)+.34*corners(t+3.,.061,tick,to.w+5.))*bow.w*open; }
void main(){ float t=place.x; u=place; power=from.w;
  vec4 a=modelViewMatrix*vec4(along(t),1.), b=modelViewMatrix*vec4(along(t+.012),1.), c=modelViewMatrix*vec4(along(t-.012),1.);
  vec2 way=b.xy/b.z-c.xy/c.z; way/=max(length(way),1e-6);
  float wide=broad*length(modelMatrix[0].xyz)*(.35+.65*power)*(1.-.75*t*t); wide=max(wide,-a.z*.0026);
  a.xy+=vec2(-way.y,way.x)*place.y*wide; seenAt=a.xyz; gl_Position=projectionMatrix*a; if(power<=0.) gl_Position=vec4(2.,2.,2.,1.); }`;

const FRAGMENT = /* glsl */ `
varying vec2 u; varying float power; varying vec3 seenAt; ${LEMON} ${FOG}
void main(){ float x=abs(u.y), core=smoothstep(.27,.17,x), rim=smoothstep(.46,.36,x), halo=pow(max(1.-x,0.),2.6)*.42*power;
  vec3 c=mix(vec3(1.,.70,.06),vec3(1.25,1.2,.92),core); gl_FragColor=vec4(c*rim+lemon(.36)*halo*(1.-rim),rim)*sqrt(clearTo(seenAt));
  #include <colorspace_fragment>
}`;

/** The strip that every arc is drawn on: how far along it, and which side. */
const strip = (() => {
  const place = Array.from({ length: PIECES + 1 }, (_, i) => [i / PIECES, -1, i / PIECES, 1]).flat();
  const index = Array.from({ length: PIECES }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => i * 2 + k)).flat();
  return { place: new THREE.Float32BufferAttribute(place, 2), index };
})();

export class Arcs {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly lists;
  private readonly time = { value: Math.random() * 60 };

  /** `thick` is half of how wide the light around one is, in the units of what it is on. */
  constructor(
    readonly count: number,
    thick: number,
  ) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("place", strip.place).setIndex(strip.index);
    geometry.instanceCount = count;
    this.lists = (["from", "to", "bow"] as const).map((name) => {
      const list = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
      geometry.setAttribute(name, list);
      return list;
    }) as [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute];
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...fog, time: this.time, broad: { value: thick } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = asExtra(new THREE.Mesh(geometry, material), "lamp");
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }
  /** `wild` is how far it strays from a smooth curve, and `bow` how that curve bends in the middle. */
  set(i: number, power: number, from: THREE.Vector3, to: THREE.Vector3, wild: number, bow = vec()) {
    const [a, b, c] = this.lists;
    a.setXYZW(i, from.x, from.y, from.z, power);
    b.setXYZW(i, to.x, to.y, to.z, Math.random() * 50);
    c.setXYZW(i, bow.x, bow.y, bow.z, wild);
    for (const list of this.lists) list.needsUpdate = true;
  }
  /** It stays where it is, but gets weaker. */
  fade(i: number, by: number) {
    const [a] = this.lists;
    const left = a.getW(i) * by;
    a.setW(i, left < 0.08 ? 0 : left);
    a.needsUpdate = true;
  }
  update(dt: number) {
    this.time.value += dt;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
