// The solar station: it turns to the sun and projects the Dyson sphere around it.
// Nothing is delivered to it yet, so for now the sphere grows by itself for as long as the station stands.
import * as THREE from "three";
import type { Body } from "../building/structures";
import { clamp, ease, vec } from "../math";
import { playAt } from "../sound";
import type { DysonSphere } from "../world/sphere";
import { SUN_AT } from "../world/sun";
import { FULL, type Machine } from "./machine";

/** The middle of the lens, seen from the foot of the projector, as in art/models/projector.py (4 m to a unit). */
const LENS = vec(0, 1.545, 0.494);
/** seconds before it starts to turn, and how long that takes */
const REST = 0.9;
const TURN = 1.8;

/** The deck, the drum on it with the projector on top, and the lever in front. */
export const SOLAR_BODIES: Body[] = [
  { x: 0, z: 0, r: [1.05, 1.03, 0.96, 0.6, 0.6, 0.6, 0.6, 0.6, 0.58, 0.5, 0.46, 0.46], top: 1.2 },
  { x: 0, z: 0, r: [0, 0, 0, 0, 0, 0, 0.58, 0.58, 0.58, 0.58, 0.58, 0.58, 0.58, 0.58, 0.45, 0.4, 0.3], top: 3.4 },
  { x: 0, z: 1.15, r: [0.21, 0.21, 0.2], top: 0.28 },
];

export class SolarStation implements Machine {
  eaten = 0;
  private readonly head: THREE.Object3D;
  private readonly lamp: THREE.MeshBasicMaterial;
  private readonly way: number;
  private readonly lens = vec();
  private time = 0;
  private light = 0;
  private isAimed = false;
  private count = 0;

  constructor(
    model: THREE.Object3D,
    private readonly sphere: DysonSphere,
  ) {
    this.head = model.getObjectByName("projector")!;
    const glass = this.head.children.find(
      (part): part is THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> =>
        part instanceof THREE.Mesh && part.material instanceof THREE.MeshBasicMaterial,
    )!;
    this.lamp = glass.material = glass.material.clone();
    model.updateMatrixWorld(true);
    const { x, z } = model.worldToLocal(SUN_AT.clone());
    this.way = Math.atan2(x, z);
    this.shine();
  }

  wants() {
    return FULL;
  }
  take() {}
  get words() {
    if (!this.isAimed) return "Turning to the sun";
    if (this.sphere.isComplete) return "The Dyson sphere is complete";
    return `Projecting the Dyson sphere, ${Math.floor(this.sphere.share * 100)}%`;
  }

  update(dt: number) {
    this.time += dt;
    if (!this.isAimed) this.aim();
    else if (Math.floor(this.sphere.grown) !== this.count) {
      this.count = Math.floor(this.sphere.grown);
      this.light = 1.3;
      playAt("pane", this.lens, 0.7);
    }
    if (this.isAimed) this.light += (1 - this.light) * ease(5, dt);
    this.shine();
  }
  remove() {
    this.sphere.stop();
  }

  private aim() {
    const k = clamp((this.time - REST) / TURN, 0, 1);
    // slowly at first, and a little too far before it stops
    this.head.rotation.y = this.way * (k * k * (3 - 2 * k) + 0.05 * Math.sin(k * Math.PI) * Math.sin(k * 9));
    if (k < 1) return;
    this.isAimed = true;
    this.head.updateWorldMatrix(true, false);
    this.head.localToWorld(this.lens.copy(LENS));
    this.sphere.start(this.lens);
    playAt("linked", this.lens);
  }
  /** Dark until it projects, and a flash for every hexagon. */
  private shine() {
    this.lamp.color.setScalar(0.3 + 0.75 * this.light);
  }
}
