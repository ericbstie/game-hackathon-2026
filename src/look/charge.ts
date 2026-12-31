// Lightning that is pressed together: a ball that boils, with sparks that jump over it.
import * as THREE from "three";
import { TAU, vec } from "../math";
import { Arcs } from "./arcs";
import { FOG, fog } from "./fog";
import { LEMON } from "./lemon";
import { asExtra, NOISE } from "./paint";

const SPARKS = 9;
const sphere = new THREE.IcosahedronGeometry(1, 5);
const VERTEX = /* glsl */ `
uniform float time; varying vec3 at, n, v; ${NOISE}
void main(){ at=position; vec3 p=position*(1.+.16*(n3(position*2.2+time*2.6)-.5)); vec4 q=modelViewMatrix*vec4(p,1.); v=-q.xyz; n=normalMatrix*normal; gl_Position=projectionMatrix*q; }`;
const FRAGMENT = /* glsl */ `
uniform float time, power; varying vec3 at, n, v; ${NOISE} ${LEMON} ${FOG}
void main(){ float facing=clamp(dot(normalize(n),normalize(v)),0.,1.); vec3 q=at*2.1+vec3(0.,time*.9,0.); q+=.8*(vec3(n3(q*1.3+time),n3(q*1.3+5.),n3(q*1.3+9.))-.5);
  float boil=n3(q)*.65+n3(q*2.7+time*1.7)*.35, vein=1.-abs(2.*n3(q*1.5+20.)-1.);
  vec3 c=lemon(.02+.72*facing*facing+.75*(boil-.5)+.25*power); c=mix(c,vec3(1.3,1.26,1.),smoothstep(.90,.94,vein)*smoothstep(.15,.45,facing));
  gl_FragColor=vec4(fogged(c,c,.3,-v),1.);
  #include <colorspace_fragment>
}`;

/** One of radius 1, that you can make any size. */
export class Ball {
  readonly mesh = new THREE.Group();
  private readonly uniforms = { ...fog, time: { value: Math.random() * 50 }, power: { value: 0.5 } };
  private readonly body;
  private readonly arcs = new Arcs(SPARKS, 0.13);
  private readonly left = Array.from({ length: SPARKS }, () => 0);

  constructor() {
    this.body = asExtra(
      new THREE.Mesh(
        sphere,
        new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms }),
      ),
      "lamp",
    );
    this.mesh.add(this.body, this.arcs.mesh);
    this.update(0, 0.7);
  }
  /** `power` from 0 to 1: how fiercely it sparks. */
  update(dt: number, power: number) {
    this.uniforms.time.value += dt * (0.6 + power);
    this.uniforms.power.value = power;
    this.arcs.update(dt);
    for (const [i, left] of this.left.entries()) {
      this.left[i] = left - dt;
      if (left > 0) continue;
      this.left[i] = 0.06 + Math.random() * 0.16;
      // from one place on it to another, over the outside
      const from = vec().randomDirection();
      const to = from
        .clone()
        .applyAxisAngle(vec().randomDirection().cross(from).normalize(), 0.5 + Math.random() * 0.8);
      const out = from.clone().add(to).normalize();
      this.arcs.set(
        i,
        Math.random() < 0.3 + 0.7 * power ? 0.45 + 0.55 * power : 0,
        from.multiplyScalar(0.92),
        to.multiplyScalar(0.92),
        0.2,
        out.multiplyScalar(0.35 + 0.5 * Math.random() * power),
      );
    }
  }
  dispose() {
    this.body.material.dispose();
    this.arcs.dispose();
  }
}

/** A charge to carry, for a picture of it: always the same one. */
export function makeCharge() {
  const ball = new Ball();
  const arcs = new Arcs(9, 0.1);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3;
    const at = (turn: number, far: number) => vec(Math.sin(turn) * far, Math.cos(turn) * far, 0.35);
    const long = i % 2 ? 0.75 : 1.15;
    arcs.set(i, 1, at(a, 0.9), at(a + 0.2, 0.95 + long * 0.5), 0.13);
  }
  ball.mesh.add(arcs.mesh);
  return ball.mesh;
}
