// The storage tank: keeps everything that is piped into it, in layers behind a window, until something else takes it.
import type * as THREE from "three";
import { vec } from "../math";
import { type Resource, RESOURCES } from "../resources";
import { playAt } from "../sound";
import { Hold, holdWindow } from "./hold";
import { FULL, type Source, TAKES, type Tank } from "./machine";

/** lumps it holds */
const SPACE = 240;

export function fitStore(model: THREE.Object3D) {
  model.add(holdWindow());
}

export class Store implements Tank, Source {
  eaten = 0;
  readonly sieves = { in: new Set<Resource>(), out: new Set<Resource>() };
  readonly space = SPACE;
  readonly every = 0.6;
  isOpen = false;
  private readonly hold;
  private lid = 0;
  private swing = 0;
  private readonly hatch;

  constructor(private readonly model: THREE.Object3D) {
    this.hold = new Hold(model, SPACE);
    this.hatch = model.getObjectByName("hatch")!;
  }

  get counts() {
    return this.hold.counts;
  }
  wants(resource: Resource, coming: Resource[]) {
    return this.roomFor(resource, coming) ? TAKES : FULL;
  }
  take(resource: Resource, input: number) {
    this.eaten++;
    this.hold.add(resource, input ? 0.9 : -0.9);
    playAt("splash", this.model.getWorldPosition(vec()), 0.6);
  }
  offers() {
    return RESOURCES.filter((resource) => this.counts[resource]);
  }
  draw(resource: Resource) {
    this.hold.take(0.5, resource);
  }
  roomFor(_: Resource, coming: Resource[]) {
    return Math.max(0, SPACE - this.hold.count - coming.length);
  }
  handle(resource: Resource, by: number) {
    this.counts[resource] += by;
    this.shake(1);
    playAt("splash", this.model.getWorldPosition(vec()), 0.6);
  }
  shake(strength: number) {
    this.hold.shake(strength);
  }
  get words() {
    const { count } = this.hold;
    if (count >= SPACE) return "Full";
    return count ? `${count} of ${SPACE}` : "Empty";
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
