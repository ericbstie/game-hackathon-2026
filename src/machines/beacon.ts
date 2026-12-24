// The beacon: a column of light, tall enough to find from another planet. It burns brighter on whatever is piped in.
import * as THREE from "three";
import { clamp, smoothstep } from "../math";
import type { Stuff } from "../resources";
import { ASKS, IF_NEEDED, type Machine } from "./machine";

/** seconds it burns on one lump */
const BURN = 40;
const SHAPE = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);

export function lightColumn() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      on: { value: 0 },
      fed: { value: 0 },
      since: { value: 9 },
      tint: { value: new THREE.Color() },
    },
    vertexShader: `uniform float on,fed; varying vec2 u;
      void main(){ u=uv; vec4 c=modelViewMatrix*vec4(0.,position.y*on,0.,1.), up=modelViewMatrix*vec4(0.,1.,0.,0.); vec2 side=normalize(vec2(up.y,-up.x)+1e-5);
        c.xy+=side*position.x*max(.55,-c.z*.0075)*(1.+.9*fed); gl_Position=projectionMatrix*c; }`,
    fragmentShader: `uniform float time,on,fed,since; uniform vec3 tint; varying vec2 u;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
      float n(vec2 x){ vec2 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ float x=abs(u.x*2.-1.), core=exp(-x*x*30.), brush=.55+.75*n(vec2(u.x*13.,u.y*16.-time*.7));
        float a=(exp(-x*x*7.)*.55+exp(-x*x*60.)*.45)*pow(1.-u.y,1.3)*smoothstep(0.,.015,u.y)*smoothstep(1.,.7,x)*brush;
        float wave=(u.y-since*.7)/.05; a*=1.+fed*.8+2.2*exp(-wave*wave);
        vec3 c=mix(mix(vec3(1.,.42,.12),vec3(1.,.8,.42),core),mix(tint,vec3(1.),.45*core),min(1.,fed*1.3));
        gl_FragColor=vec4(c,a*on);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(SHAPE, material);
  mesh.scale.set(1, 90, 1);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

export class Beacon implements Machine {
  eaten = 0;
  private on = 0;
  /** what is left of the last lump, from 1 to 0, and the seconds since it came */
  private fed = 0;
  private since = 9;
  private time = 0;
  private readonly column = lightColumn();

  constructor(model: THREE.Object3D, scene: THREE.Scene) {
    this.column.position.copy(model.localToWorld(new THREE.Vector3(0, 1.81, 0)));
    this.column.quaternion.copy(model.quaternion);
    scene.add(this.column);
  }
  wants() {
    return this.fed < 0.75 ? ASKS : IF_NEEDED;
  }
  take({ colour }: Stuff) {
    this.eaten++;
    this.fed = 1;
    this.since = 0;
    this.column.material.uniforms.tint!.value.copy(colour);
  }
  update(dt: number) {
    this.time += dt;
    this.on = clamp(this.on + dt * 0.7, 0, 1);
    this.fed = Math.max(0, this.fed - dt / BURN);
    this.since += dt;
    const { on, time, fed, since } = this.column.material.uniforms;
    on!.value = smoothstep(this.on, 0, 1);
    time!.value = this.time;
    fed!.value = Math.min(1, this.fed * 2.5, this.since * 4);
    since!.value = this.since;
  }
  remove() {
    this.column.removeFromParent();
  }
}
