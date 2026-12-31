// The carrier, as in art/models/carrier.py: its engines and legs, where its ways in are, what you bump into, and the arm of a dock
// that holds on to it. Everything about its shape is in its own units.
import * as THREE from "three";
import type { Dust } from "../effects";
import { FOG, fog } from "../look/fog";
import { Flames, Glow, Trail } from "../look/exhaust";
import { asExtra, loadModel } from "../look/paint";
import { clamp, ease, smoothstep, TAU, vec, type XYZ } from "../math";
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
      { from: [side * 0.5, 0.68, z], to: [side * 0.64, 0.1, z], r: 0.07 },
      { at: [side * 0.64, 0.035, z], half: [0.16, 0.07, 0.16] },
    ]),
  ]),
  { at: [0, 2.05, 0], half: [0.1, 0.38, 0.1] },
  { at: [0, 1.8, 0.93], half: [0.13, 0.12, 0.12] },
];

/** where the fire comes out of its two engines, and of the nozzles under it that it lifts off with */
const NOZZLES = [1, -1].map((side): XYZ => [side * 0.56, 1.81, -1.56]);
const LIFTS = [1, -1].flatMap((side) => [0.34, -0.8].map((z): XYZ => [side * 0.27, 0.36, z]));
const DOWN = new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), -TAU / 4);
const LAMP: XYZ = [0, 1.8, 1.02];

/** Where its feet are, which way a leg slides, and how far it goes in. */
const FEET = [1, -1].flatMap((side) => [0.45, -0.92].map((z) => vec(side * 0.64, 0, z)));
const INWARD = vec(-0.14, 0.62, 0).normalize();
const TUCKED = 0.32;
/** how far up, in metres, it begins to feel the ground */
export const HOVER = 20;

/** The ship with the windows of a storage chest in its sides, standing on its legs. */
export async function loadCarrier() {
  const [{ model: hull }, { model: leg }] = await Promise.all([loadModel("carrier"), loadModel("leg")]);
  hull.name = "hull";
  for (const side of [1, -1]) {
    const pane = holdWindow(0.72);
    pane.position.set(0, 0.2, 0.18);
    pane.rotation.y = (side * TAU) / 4;
    hull.add(pane);
  }
  const carrier = new THREE.Group().add(hull);
  carrier.name = "carrier";
  for (const foot of FEET) {
    const one = leg.clone();
    one.position.copy(foot);
    if (foot.x < 0) one.rotation.y = TAU / 2;
    carrier.add(one);
  }
  return carrier;
}

/** What moves on a carrier by itself while something else flies it. */
export class Carrier {
  private readonly hull: THREE.Object3D;
  private readonly legs: THREE.Object3D[];
  private readonly back: Flames;
  private readonly under: Flames;
  private readonly glows: Glow[];
  private readonly trails: Trail[];
  private readonly beam;
  private time = Math.random() * 9;
  private push = 0;
  private lift = 0;
  private landing = 1;
  /** how far it has sunk through its legs, and how fast that goes */
  private sunk = 0;
  private sinking = 0;

  constructor(
    readonly model: THREE.Object3D,
    /** none where there is no ground */
    public dust?: Dust,
  ) {
    this.hull = model.getObjectByName("hull")!;
    this.legs = model.children.filter((child) => child.name === "leg");
    this.back = new Flames(
      this.hull,
      NOZZLES.map((at) => ({ at })),
    );
    this.under = new Flames(
      this.hull,
      LIFTS.map((at) => ({ at, turn: DOWN, wide: 0.5, long: 0.42 })),
    );
    this.glows = NOZZLES.map(([x, y, z]) => new Glow(this.hull, [x, y, z - 0.12], 0.95));
    this.trails = NOZZLES.map((at) => new Trail(model, vec(...at), 0.24 * CARRIER));
    this.beam = makeBeam();
    this.beam.position.set(...LAMP);
    this.hull.add(this.beam);
  }

  /** Call every frame, after moving the model. `thrust` goes from 0 to 1, and `landing` from 0, in flight, to 1 with its feet on
   * the ground: 1 - height / HOVER. Close to the ground it hangs on the nozzles under it, and higher up its two engines take over. */
  fly(dt: number, thrust: number, landing: number) {
    this.time += dt;
    const { time, hull } = this;
    this.lift += (thrust * smoothstep(landing, 0.1, 0.75) - this.lift) * ease(7, dt);
    this.push += (thrust * (1 - 0.8 * smoothstep(landing, 0.45, 0.95)) - this.push) * ease(5, dt);
    this.back.burn(dt, this.push);
    this.under.burn(dt, this.lift);
    for (const glow of this.glows) glow.shine(dt, this.push);
    for (const trail of this.trails) trail.update(dt, this.push * (1 - landing));
    const isLit = clamp(thrust * 3, 0, 1);
    this.beam.material.uniforms.power!.value += (isLit - this.beam.material.uniforms.power!.value) * ease(4, dt);
    this.beam.visible = this.beam.material.uniforms.power!.value > 0.01;

    // the legs take the weight when it comes down, and let go before it lifts off
    if (landing === 1 && this.landing < 1) this.sinking = 0.75;
    this.landing = landing;
    const rest = landing === 1 ? -0.05 * this.lift : 0;
    this.sinking += ((rest - this.sunk) * 95 - this.sinking * 9) * dt;
    this.sunk = clamp(this.sunk + this.sinking * dt, -0.08, 0.15);
    const tucked = TUCKED * (1 - smoothstep(landing, 0.35, 0.8));
    for (const [i, leg] of this.legs.entries()) {
      const [foot, side] = [FEET[i]!, Math.sign(FEET[i]!.x)];
      leg.position.set(foot.x + side * INWARD.x * tucked, INWARD.y * tucked, foot.z);
    }
    // it trembles on its engines, and sways a little on the fire under it
    const shake = 0.004 * thrust;
    const sway = this.lift * (1 - smoothstep(landing, 0.97, 1));
    hull.position.set(shake * Math.sin(time * 71), shake * Math.sin(time * 83) - this.sunk, 0);
    hull.rotation.set(0.018 * Math.sin(time * 1.7) * sway, 0, 0.026 * Math.sin(time * 2.3) * sway);
    if (this.dust && this.lift > 0.05 && landing > 0.3 && Math.random() < dt * 55 * this.lift) this.blow(landing);
  }

  /** The fire under it blows dust away over the ground. */
  private blow(landing: number) {
    const a = Math.random() * TAU;
    const way = vec(Math.sin(a), 0, Math.cos(a));
    const at = way
      .clone()
      .multiplyScalar(0.5)
      .setY(0.04 - ((1 - landing) * HOVER) / CARRIER);
    const velocity = way.multiplyScalar(3 + 6 * landing).setY(0.7);
    this.dust?.puff(
      this.model.localToWorld(at),
      velocity.applyQuaternion(this.model.getWorldQuaternion(new THREE.Quaternion())),
      1.2 + landing,
      0.8,
    );
  }
}

/** The light of its lamp, ahead of it. */
function makeBeam() {
  const geometry = new THREE.CylinderGeometry(1.1, 0.07, 1, 32, 1, true).rotateX(TAU / 4).translate(0, 0, 0.5);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...fog, power: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 n, w; varying float k;
      void main(){ k=position.z; vec4 world=modelMatrix*vec4(position.xy,k*5.5,1.); w=world.xyz; n=mat3(modelMatrix)*normalize(vec3(position.xy,-.2*length(position.xy))); gl_Position=projectionMatrix*viewMatrix*world; }`,
    fragmentShader: `uniform float power; varying vec3 n, w; varying float k; ${FOG}
      void main(){ float ahead=abs(dot(normalize(n),normalize(cameraPosition-w))); gl_FragColor=vec4(vec3(1.,.80,.46)*.17*power*ahead*ahead*pow(1.-k,1.6)*clearTo((viewMatrix*vec4(w,1.)).xyz),1.);
        #include <colorspace_fragment>
      }`,
  });
  const beam = asExtra(new THREE.Mesh(geometry, material), "lamp");
  beam.frustumCulled = false;
  beam.renderOrder = 4;
  return beam;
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
