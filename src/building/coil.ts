// The second part of a harvester: a coil that hangs in your hands after you place the first, until you put it around a bolt.
import * as THREE from "three";
import { FITS, hologram, hologramMesh, REFUSED, toHologram } from "../look/hologram";
import { COIL_OUT, COIL_SCALE, makeWire, WIRE_OUT } from "../machines/harvester";
import { ease, vec } from "../math";
import { play } from "../sound";
import type { Planet, Rod } from "../world/planet";
import type { Building } from "./building";
import type { Buildings } from "./buildings";

/** the longest wire there is, in metres, and where on the first part it starts to count */
const WIRE = 12;
const HIGH = 3;
/** how far beside a rod you can aim, in metres */
const BESIDE = 2.6;
/** where the coil hangs when it fits nowhere, in metres before you */
const AHEAD = 6;

export interface Seated {
  position: THREE.Vector3;
  turn: THREE.Quaternion;
}

/** Around a rod, with the end of its wire towards the machine. */
export function coilOn({ position, way }: Rod, machine: THREE.Vector3): Seated {
  const to = vec().subVectors(machine, position);
  const z = to.addScaledVector(way, -to.dot(way)).normalize();
  const turn = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(vec().crossVectors(way, z), way, z),
  );
  return { position: position.clone(), turn };
}
/** How the wire hangs between a machine and its coil. */
export function wireFrom({ model, place: { up }, structure: { scale } }: Building, { position, turn }: Seated) {
  const from = vec(...WIRE_OUT)
    .multiplyScalar(scale)
    .applyQuaternion(model.quaternion)
    .add(model.position);
  const out = vec(...COIL_OUT).applyQuaternion(turn);
  const to = position.clone().addScaledVector(out, COIL_SCALE);
  const slack = from.distanceTo(to) * 0.35;
  return new THREE.CubicBezierCurve3(
    from,
    from.clone().addScaledVector(up, slack),
    to.clone().addScaledVector(out.normalize(), slack),
    to,
  );
}

export class Coil {
  /** the machine that waits for it */
  building: Building | null = null;
  /** where a click puts it */
  private rod: Rod | null = null;
  private readonly material = hologram();
  private readonly ghost: THREE.Object3D;
  private wire: THREE.Mesh | null = null;
  private wasShown = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly buildings: Buildings,
    model: THREE.Object3D,
  ) {
    this.ghost = toHologram(model, this.material);
    this.ghost.scale.setScalar(COIL_SCALE);
    this.ghost.visible = false;
    scene.add(this.ghost);
  }

  /** The rods that a harvester here could reach. */
  around(planet: Planet, position: THREE.Vector3, up: THREE.Vector3) {
    const from = position.clone().addScaledVector(up, HIGH);
    return planet.rods.filter((rod) => rod.position.distanceTo(from) < WIRE && !this.buildings.isTaken(rod));
  }
  /** Lets go of it. */
  drop() {
    this.building = null;
    this.hide();
  }
  hide() {
    this.ghost.visible = this.wasShown = false;
    this.setRod(null);
  }
  /** Puts it where it is shown. */
  click() {
    if (!this.building || !this.rod) return false;
    this.buildings.attach(this.building, this.rod);
    this.drop();
    return true;
  }

  /** Shows it on the rod that you point at, or before you when there is none. Returns whether it fits. */
  aim(ray: THREE.Ray, camera: THREE.Camera, dt: number, time: number) {
    const { place, model } = this.building!;
    let best: Rod | null = null;
    let near = BESIDE;
    const at = vec();
    for (const rod of this.around(place.planet!, place.position, place.up)) {
      ray.closestPointToPoint(rod.position, at);
      // along the rod it may be further off than beside it
      const off = at.sub(rod.position);
      const beside = off.addScaledVector(rod.way, -off.dot(rod.way) * 0.4).length();
      if (beside < near) [best, near] = [rod, beside];
    }
    if (best && best !== this.rod) play("valid");
    this.setRod(best);
    const { position, turn } = best
      ? coilOn(best, model.position)
      : { position: ray.at(AHEAD, vec()), turn: camera.quaternion };
    const k = this.wasShown ? ease(best ? 20 : 26, dt) : 1;
    this.ghost.visible = this.wasShown = true;
    this.ghost.position.lerp(position, k);
    this.ghost.quaternion.slerp(turn, k);
    const { color, strength, time: now } = this.material.uniforms;
    now!.value = time;
    color!.value.set(best ? FITS : REFUSED);
    strength!.value = best ? 1.2 + 0.15 * Math.sin(time * 5) : 1.9;
    return !!best;
  }
  private setRod(rod: Rod | null) {
    if (rod === this.rod) return;
    this.rod = rod;
    this.wire?.removeFromParent();
    this.wire?.geometry.dispose();
    this.wire = null;
    if (!rod || !this.building) return;
    const { geometry } = makeWire(wireFrom(this.building, coilOn(rod, this.building.model.position)));
    this.wire = hologramMesh(geometry, this.material);
    this.scene.add(this.wire);
  }
}
