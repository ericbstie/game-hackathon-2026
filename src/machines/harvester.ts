// A STAND-IN: the model designer makes the real one.
import * as THREE from "three";
import type { Bolt } from "../look/bolt";
import type { XYZ } from "../math";
import { FULL, type Machine } from "./machine";

/** Where the wire leaves the compressor and the coil, in model units. */
export const WIRE_OUT: XYZ = [0, 2.2, 0];
export const COIL_OUT: XYZ = [0, 0, 1.6];
/** metres for each model unit of the coil */
export const COIL_SCALE = 1;

/** The wire from the compressor to the coil, along a curve in the world. */
export function makeWire(curve: THREE.Curve<THREE.Vector3>) {
  const geometry = new THREE.TubeGeometry(curve, 40, 0.09, 8);
  return new THREE.Mesh(geometry, new THREE.MeshToonMaterial({ color: "#c98a5a" }));
}
export function standInCoil() {
  const model = new THREE.Group();
  for (const y of [-0.8, -0.27, 0.27, 0.8]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.3, 0.26, 10, 28).rotateX(Math.PI / 2).translate(0, y, 0),
      new THREE.MeshToonMaterial({ color: "#3a2a55" }),
    );
    ring.castShadow = true;
    model.add(ring);
  }
  return model;
}

export class Harvester implements Machine {
  eaten = 0;
  constructor(
    _model: THREE.Object3D,
    _coil: THREE.Object3D,
    _wire: THREE.Object3D,
    private readonly rod: { bolt: Bolt; slot: number },
  ) {}
  wants() {
    return FULL;
  }
  take() {}
  /** A charge leaves. */
  stroke() {
    this.rod.bolt.pull(this.rod.slot);
  }
  update() {}
}
