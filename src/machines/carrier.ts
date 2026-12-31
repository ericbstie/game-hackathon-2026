// The carrier, as in art/models/carrier.py: its windows, where its ways in are, what you bump into, and the arm of a dock that
// holds on to it. Everything about its shape is in its own units.
import * as THREE from "three";
import { FIRE, NOISE } from "../look/paint";
import { TAU, type XYZ } from "../math";
import { enliven, type LivePipe, spoutGeometry, stillMesh } from "../pipes/paint";
import type { Hitbox } from "../world/hitbox";
import { holdWindow } from "./hold";

/** its size in metres to a unit, and how many lumps fit in it */
export const CARRIER = 2.9;
export const ROOM = 60;
/** the height of its middle, half its width and height, and how much of its corners is cut off */
export const HOLD = { middle: 1.1, wide: 0.76, high: 0.66, corner: 0.27 };
/** where the way in on its right is; there is another on its left */
export const PORT: XYZ = [0.91, HOLD.middle, -0.66];

export const CARRIER_HITBOXES: Hitbox[] = [
  // the hold with its cut corners, its nose and its tail
  { at: [0, 1.1, -0.1], half: [0.79, 0.39, 0.98] },
  { at: [0, 1.1, -0.1], half: [0.49, 0.69, 0.98] },
  { at: [0, 1.1, 1.25], half: [0.6, 0.5, 0.4] },
  { at: [0, 1.1, -1.27], half: [0.6, 0.54, 0.2] },
  ...[1, -1].flatMap((side): Hitbox[] => [
    { at: [side * 0.8, 1.1, -0.66], half: [0.11, 0.27, 0.3] },
    { at: [side * 0.56, 1.81, -1.09], half: [0.27, 0.27, 0.69] },
    ...[0.45, -0.92].flatMap((z): Hitbox[] => [
      { from: [side * 0.5, 0.68, z * 0.88], to: [side * 0.64, 0.1, z], r: 0.07 },
      { at: [side * 0.64, 0.035, z], half: [0.16, 0.07, 0.16] },
    ]),
  ]),
  { at: [0, 2.05, 0], half: [0.1, 0.38, 0.1] },
  { at: [0, 1.8, 0.93], half: [0.13, 0.12, 0.12] },
];

/** where the fire comes out of its two engines */
const NOZZLE: XYZ = [0.56, 1.81, -1.56];

/** The fire of its engines, while it flies. */
export class Engines {
  private readonly flames: THREE.Mesh[];
  private readonly uniforms = { time: { value: Math.random() * 9 }, push: { value: 0 } };

  constructor(carrier: THREE.Object3D) {
    const cone = new THREE.CylinderGeometry(0.03, 0.2, 1, 12, 12, true).rotateX(-TAU / 4).translate(0, 0, -0.5);
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
      vertexShader: `uniform float time, push; varying vec3 at, out_, w; ${NOISE}
        void main(){ float k=-position.z, wild=n3(vec3(k*4.+time*9.,time*3.,modelMatrix[3].x))-.5;
          vec3 p=vec3(position.xy*(1.+.7*sin(k*3.1416)*push+.5*wild*k)+wild*.12*k,position.z*(.35+1.9*push)*(1.+.25*sin(time*31.)));
          at=vec3(position.xy*5.,k); out_=normalize(mat3(modelMatrix)*vec3(position.xy,0.));
          vec4 world=modelMatrix*vec4(p,1.); w=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }`,
      fragmentShader: `uniform float time; varying vec3 at, out_, w; ${NOISE} ${FIRE}
        void main(){ float streak=n3(vec3(at.xy*3.5,at.z*2.6+time*7.)), ahead=abs(dot(normalize(out_),normalize(cameraPosition-w)));
          if(at.z>.45+.75*streak) discard;
          gl_FragColor=vec4(fire(.30+.95*ahead*(1.-at.z)+.7*(streak-.5)),1.);
          #include <colorspace_fragment>
        }`,
    });
    this.flames = [1, -1].map((side) => {
      const flame = new THREE.Mesh(cone, material);
      flame.position.set(side * NOZZLE[0], NOZZLE[1], NOZZLE[2]);
      flame.frustumCulled = false;
      carrier.add(flame);
      return flame;
    });
    this.burn(0, 0);
  }
  /** `push` goes from 0, off, to 1. */
  burn(push: number, dt: number) {
    this.uniforms.time.value += dt;
    this.uniforms.push.value = push;
    for (const flame of this.flames) flame.visible = push > 0.02;
  }
}

/** The window of a storage chest, on either side. */
export function addWindows(carrier: THREE.Object3D) {
  for (const side of [1, -1]) {
    const pane = holdWindow(0.72);
    pane.position.set(0, 0.2, 0.18);
    pane.rotation.y = (side * TAU) / 4;
    carrier.add(pane);
  }
}

/** The straight pipe that comes out of a dock towards +x, in metres: from where to where it reaches, and how far it slides back. */
export interface Reach {
  from: number;
  to: number;
  y: number;
  z: number;
  slide: number;
}
const THICK = 0.6;
/** Adds the arm to a model of `scale` metres to a unit, holding on to the carrier. */
export function addArm(model: THREE.Object3D, { from, to, y, z }: Reach, scale: number) {
  const path = [from, (from + to) / 2, to].map((x): [number, number, number, number] => [x, y, z, THICK]);
  const { geometry, length } = spoutGeometry({ path, out: [1, 0, 0] });
  const mesh = stillMesh(geometry);
  mesh.name = "arm";
  mesh.scale.setScalar(1 / scale);
  mesh.userData.length = length;
  model.add(mesh);
}
export class Arm {
  readonly live: LivePipe;
  readonly length: number;

  constructor(
    model: THREE.Object3D,
    private readonly reach: Reach,
    private readonly scale: number,
  ) {
    ({ live: this.live, length: this.length } = enliven(model.getObjectByName("arm") as THREE.Mesh));
    this.slide(0);
  }
  /** `k` goes from 0, inside the dock, to 1, on the carrier. It shoots out and springs back a little. */
  slide(k: number) {
    const out = k === 1 ? 1 : 1 - Math.exp(-6 * k) * Math.cos(9 * k);
    this.live.mesh.position.x = (Math.min(out, 1.015) - 1) * (this.reach.slide / this.scale);
  }
}
