// The storage tank: keeps everything that is piped into it, in layers behind a window.
import type * as THREE from "three";
import { vec } from "../math";
import type { Stuff } from "../resources";
import { playAt } from "../sound";
import { Hold, holdWindow } from "./hold";
import { FULL, type Machine, TAKES } from "./machine";

/** lumps it holds */
export const SPACE = 240;

export function fitStore(model: THREE.Object3D) {
  model.add(holdWindow());
}

export class Store implements Machine {
  isOpen = false;
  private readonly hold;
  private lid = 0;
  private swing = 0;
  private readonly hatch;

  constructor(private readonly model: THREE.Object3D) {
    this.hold = new Hold(model, SPACE);
    this.hatch = model.getObjectByName("hatch")!;
  }

  /** nothing ever leaves it */
  get eaten() {
    return this.hold.count;
  }
  get stacks() {
    return this.hold.stacks;
  }
  wants(coming: number) {
    return this.eaten + coming < SPACE ? TAKES : FULL;
  }
  take(stuff: Stuff, input: number) {
    this.hold.add(stuff, input ? 0.9 : -0.9);
    playAt("splash", this.model.getWorldPosition(vec()), 0.6);
  }
  shake(strength: number) {
    this.hold.shake(strength);
  }
  get words() {
    if (this.eaten >= SPACE) return "Full";
    return this.eaten ? `${this.eaten} of ${SPACE}` : "Empty for now";
  }

  update(dt: number, eye: THREE.Vector3) {
    this.swing = (this.swing + ((this.isOpen ? 1 : 0) - this.lid) * 90 * dt) * Math.exp(-dt * 9);
    this.lid += this.swing * dt;
    if (this.lid < 0) {
      this.lid = 0;
      this.swing *= -0.25;
    }
    this.hatch.rotation.x = -1.95 * this.lid;
    this.hold.update(dt, this.model.getWorldPosition(vec()).distanceTo(eye) < 260);
  }
}
