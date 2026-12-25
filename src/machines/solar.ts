// The solar station: it goes around the sun and projects the Dyson sphere around it.
// Nothing is delivered to it yet, so for now the sphere grows by itself for as long as the station is there.
import * as THREE from "three";
import { clamp, ease, vec } from "../math";
import { playAt } from "../sound";
import type { Hitbox } from "../world/hitbox";
import type { DysonSphere } from "../world/sphere";
import { FULL, type Machine } from "./machine";

/** The middle of the lens, seen from the foot of the projector, as in art/models/projector.py (4 m to a unit). */
const LENS = vec(0, 1.545, 0.494);
/** seconds before it starts to turn, and how long that takes */
const REST = 0.9;
const TURN = 1.8;
/** how far it has to turn */
const WAY = -2.2;

export const SOLAR_HITBOXES: Hitbox[] = [
  { at: [0, 0, 0], half: [1.05, 0.35, 1.05], turn: [Math.sin(Math.PI / 12), 0, 0, Math.cos(Math.PI / 12)] },
  { from: [0, 0.4, 0.2], to: [0, 2.3, 1.3], r: 0.55 },
];

export class SolarStation implements Machine {
  eaten = 0;
  private readonly head: THREE.Object3D;
  private readonly lamp: THREE.MeshBasicMaterial;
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
    this.head.rotation.y = WAY;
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
    else if (this.sphere.count !== this.count) {
      this.count = this.sphere.count;
      this.light = 1.3;
      playAt("pane", this.lens, 0.7);
    }
    this.findLens();
    if (this.isAimed) this.light += (1 - this.light) * ease(5, dt);
    this.shine();
  }
  remove() {
    this.sphere.stop();
  }

  private aim() {
    const k = clamp((this.time - REST) / TURN, 0, 1);
    // slowly at first, and a little too far before it stops
    this.head.rotation.y = WAY * (1 - k * k * (3 - 2 * k) - 0.05 * Math.sin(k * Math.PI) * Math.sin(k * 9));
    if (k < 1) return;
    this.isAimed = true;
    this.findLens();
    this.sphere.start(this.lens);
    playAt("linked", this.lens);
  }
  /** The station moves, and its lens with it. */
  private findLens() {
    this.head.updateWorldMatrix(true, false);
    this.head.localToWorld(this.lens.copy(LENS));
  }
  /** Dark until it projects, and a flash for every hexagon. */
  private shine() {
    this.lamp.color.setScalar(0.3 + 0.75 * this.light);
  }
}
