// What the guide is about lights up in the world: light rises around it, and a building glows itself.
import * as THREE from "three";
import { FOG, fog } from "../look/fog";
import { hologram, overlay } from "../look/hologram";
import { NOISE } from "../look/paint";
import { ease } from "../math";
import { LIGHT } from "./pane";

const SHAPE = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0);
/** how far off you still see it, in metres */
const FAR = 330;

export interface Lit {
  position: THREE.Vector3;
  turn: THREE.Quaternion;
  /** how far around it the light is, in metres */
  wide: number;
  model?: THREE.Object3D;
}

/** One for each thing. It goes out slowly, and then it can be lit for something else. */
export class Beacon {
  thing: unknown = null;
  private lit: Lit | null = null;
  private readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly shell = Object.assign(hologram(), {
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  private unmark = () => {};
  private glow = 0;
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.shell.uniforms.color!.value.set(LIGHT);
    // strokes that rise, and a band of them that runs ahead
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...fog, color: { value: new THREE.Color(LIGHT) }, time: { value: 0 }, glow: { value: 0 } },
      vertexShader:
        "varying vec2 u; varying vec3 seenAt; void main(){ u=uv; vec4 seen=modelViewMatrix*vec4(position,1.); seenAt=seen.xyz; gl_Position=projectionMatrix*seen; }",
      fragmentShader: `uniform vec3 color; uniform float time, glow; varying vec2 u; varying vec3 seenAt; ${NOISE} ${FOG}
        void main(){ float s=n3(vec3(u.x*40.,u.y*2.4-time*.7,3.)), low=1.-u.y, band=fract(u.y*1.4-time*.32);
          float a=low*low*(.2+.45*smoothstep(.42,.75,s))+low*.3*smoothstep(.82,.97,band)*smoothstep(1.,.97,band);
          gl_FragColor=vec4(color,a*glow*sqrt(clearTo(seenAt)));
          #include <colorspace_fragment>
        }`,
    });
    this.light = new THREE.Mesh(SHAPE, material);
    this.light.renderOrder = 7;
    this.light.visible = false;
    scene.add(this.light);
  }

  get isFree() {
    return !this.lit;
  }
  start(thing: unknown, lit: Lit) {
    this.thing = thing;
    this.lit = lit;
    if (lit.model) this.unmark = overlay(lit.model, this.shell);
  }
  stop() {
    this.thing = null;
  }
  update(dt: number, eye: THREE.Vector3) {
    const { lit, light } = this;
    if (!lit) return;
    this.time += dt;
    this.glow += (Number(!!this.thing) - this.glow) * ease(6, dt);
    if (!this.thing && this.glow < 0.02) {
      this.unmark();
      this.unmark = () => {};
      this.lit = null;
      light.visible = false;
      return;
    }
    const far = lit.position.distanceTo(eye);
    light.visible = far < FAR;
    light.position.copy(lit.position);
    light.quaternion.copy(lit.turn);
    // tall enough to see from far off, and thin enough not to be in the way close by
    light.scale.set(lit.wide, 2.4 + far * 0.16, lit.wide);
    const wave = 0.5 + 0.5 * Math.sin(this.time * 2.6);
    light.material.uniforms.time!.value = this.shell.uniforms.time!.value = this.time;
    light.material.uniforms.glow!.value = this.glow * (0.8 + 0.2 * wave);
    this.shell.uniforms.strength!.value = this.glow * (0.12 + 0.6 * wave);
  }
}
