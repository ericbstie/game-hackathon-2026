// Stands in for the model of the spaceship until that is there.
import * as THREE from "three";
import type { Body } from "../building/structures";
import type { Dust } from "../effects";
import type { XYZ } from "../math";
import { Carrier, CARRIER, loadCarrier } from "./carrier";

/** its size in metres to a unit */
export const CRAFT = 2;
/** where your eyes are in it, and where you stand when you get out, in metres from the ground between its feet */
export const SEAT: XYZ = [0, 3.15, 0.9];
export const DOOR: XYZ = [4, 0, 0];
export const CRAFT_BODIES: Body[] = [-0.8, 0.8].map((z) => ({ x: 0, z, r: [0.2, 0.2, 1.2, 1.2], top: 2.4 }));

export async function loadCraft() {
  const model = await loadCarrier();
  for (const child of model.children) {
    child.position.multiplyScalar(CARRIER / CRAFT);
    child.scale.multiplyScalar(CARRIER / CRAFT);
  }
  const cockpit = new THREE.Group();
  cockpit.name = "cockpit";
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.5), new THREE.MeshToonMaterial({ color: "#39435a" }));
  dash.position.set(0, 1.2, 1);
  const projector = new THREE.Object3D();
  projector.name = "projector";
  projector.position.set(-0.2, 1.37, 0.95);
  cockpit.add(dash, projector);
  return new THREE.Group().add(model, cockpit);
}

export class Craft {
  private readonly carrier: Carrier;
  private readonly hull: THREE.Object3D;
  constructor(
    readonly model: THREE.Object3D,
    dust?: Dust,
  ) {
    this.hull = model.getObjectByName("carrier")!;
    this.carrier = new Carrier(this.hull, dust);
  }
  fly(dt: number, thrust: number, landing: number) {
    this.carrier.fly(dt, thrust, landing);
    this.hull.visible = !this.model.getObjectByName("cockpit")!.visible;
  }
  steer(_x: number, _y: number) {}
}
