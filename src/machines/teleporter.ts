// Whatever is piped into the teleporter goes straight to your bag, wherever you are: it shoots up out of the well, through
// the rings that float over it.
import * as THREE from "three";
import { vec } from "../math";
import { asExtra, NOISE } from "../look/paint";
import { RAINBOW } from "../look/glass";
import { PEARL } from "../look/pearl";
import { LIGHTS, type Resource } from "../resources";
import { type Machine, TAKES } from "./machine";

/** the well, in model units */
const WELL = { y: 1.155, r: 0.27 };
/** the height of each ring, and its size */
const RINGS = [
  [1.5, 1],
  [1.86, 0.84],
  [2.18, 0.68],
] as const;
/** seconds that a streak takes, and how many there can be at once */
const RISE = 0.6;
const STREAKS = 3;
const HIGH = 9;

export function fitTeleporter(model: THREE.Object3D, ring: THREE.Object3D) {
  for (const [i, [y, size]] of RINGS.entries()) {
    const one = ring.clone();
    one.name = `ring${i}`;
    one.position.y = y;
    one.rotation.y = i * 1.1;
    one.scale.setScalar(size);
    model.add(one);
  }
}

const beam = new THREE.CylinderGeometry(WELL.r * 0.3, WELL.r * 0.75, HIGH, 14, 1, true).translate(0, HIGH / 2, 0);
/** Brush strokes that fly up and tear apart. */
class Streak {
  private readonly uniforms = {
    age: { value: 0 },
    colour: { value: new THREE.Color() },
    /** whether it is in all colours of the rainbow, as glass is, or in those of a pearl */
    split: { value: 0 },
    pearly: { value: 0 },
  };
  readonly mesh = asExtra(
    new THREE.Mesh(
      beam,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader:
          "varying vec3 at; void main(){ at=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: `uniform float age, split, pearly; uniform vec3 colour; varying vec3 at; ${NOISE} ${RAINBOW} ${PEARL}
          void main(){ vec2 round_=normalize(at.xz); float head=age*${(HIGH * 1.35).toFixed(1)}, back=head-at.y;
            float there=smoothstep(0.,.25,back)*smoothstep(4.2,.6,back)*(1.-.5*age), stroke=n3(vec3(round_*3.4,at.y*.9-age*4.));
            if(stroke>there*.95) discard;
            float turn=atan(round_.x,round_.y)*.32+at.y*.12; vec3 c=mix(mix(colour,rainbow(fract(turn))*1.1,split),pearl(turn),pearly);
            gl_FragColor=vec4(mix(c,vec3(1.,.98,.93),smoothstep(.32,.24,stroke)*.8),1.);
            #include <colorspace_fragment>
          }`,
        side: THREE.DoubleSide,
      }),
    ),
    "lamp",
  );
  constructor() {
    this.mesh.position.y = WELL.y;
    this.mesh.visible = false;
  }
  start(resource: Resource) {
    this.uniforms.age.value = 0;
    this.uniforms.colour.value.copy(LIGHTS[resource]);
    this.uniforms.split.value = resource === "ore" ? 1 : 0;
    this.uniforms.pearly.value = resource === "obsidian" ? 1 : 0;
    this.mesh.visible = true;
  }
  update(dt: number) {
    const { age } = this.uniforms;
    age.value += dt / RISE;
    if (age.value > 1) this.mesh.visible = false;
  }
}

export class Teleporter implements Machine {
  eaten = 0;
  private readonly streaks = Array.from({ length: STREAKS }, () => new Streak());
  private readonly flash = asExtra(
    new THREE.Mesh(
      new THREE.CircleGeometry(WELL.r, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }),
    ),
    "lamp",
  );
  private readonly rings;
  private time = 0;

  constructor(
    private readonly model: THREE.Object3D,
    private readonly send: (resource: Resource) => void,
  ) {
    this.flash.position.y = WELL.y + 0.01;
    model.add(this.flash, ...this.streaks.map(({ mesh }) => mesh));
    this.rings = RINGS.map(([rest], i) => ({
      ring: model.getObjectByName(`ring${i}`)!,
      rest,
      speed: 0,
      /** seconds until it hops */
      hop: Infinity,
    }));
  }

  wants() {
    return TAKES;
  }
  take(resource: Resource) {
    this.streaks[this.eaten++ % STREAKS]!.start(resource);
    this.flash.material.color.copy(LIGHTS[resource]).lerp(new THREE.Color("white"), 0.35);
    this.flash.material.opacity = 1;
    for (const [i, one] of this.rings.entries()) one.hop = i * 0.055;
    this.send(resource);
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    for (const streak of this.streaks) if (streak.mesh.visible) streak.update(dt);
    this.flash.material.opacity *= Math.exp(-dt * 6);
    this.flash.visible = this.flash.material.opacity > 0.02;
    if (this.model.getWorldPosition(vec()).distanceTo(eye) > 160) return;
    for (const [i, one] of this.rings.entries()) {
      one.hop -= dt;
      if (one.hop < 0) [one.speed, one.hop] = [one.speed + 2.3, Infinity];
      const { ring, rest } = one;
      const float = rest + 0.025 * Math.sin(this.time * 1.7 + i * 1.4);
      one.speed = (one.speed + (float - ring.position.y) * 170 * dt) * Math.exp(-dt * 7);
      ring.position.y += one.speed * dt;
      ring.rotation.y += dt * (i % 2 ? -0.6 : 0.6) * (1 + 5 * this.flash.material.opacity);
      ring.rotation.x = 0.06 * Math.sin(this.time * 1.1 + i * 2);
    }
  }
  remove() {
    for (const { mesh } of this.streaks) mesh.material.dispose();
    this.flash.geometry.dispose();
    this.flash.material.dispose();
  }

  get words() {
    return this.eaten ? `Sent you ${this.eaten}` : "Connect a pipe to it";
  }
}
