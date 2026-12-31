// How buildings appear, work and go: they drop in squashed and spring up, heave when something passes, and shrink away.
import * as THREE from "three";
import { brushDab } from "../look/paint";
import { TAU } from "../math";
import type { Building } from "./building";

/** Changes something from 0 to 1 over a time, and cleans up after. */
interface Change {
  model?: THREE.Object3D;
  seconds: number;
  age: number;
  show(part: number): void;
  end(): void;
}
const PUFFS = 22;
const RING = new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2);

export class BuildEffects {
  private changes: Change[] = [];
  private dab: THREE.Texture | undefined;

  constructor(private readonly scene: THREE.Scene) {}

  update(dt: number) {
    this.changes = this.changes.filter((change) => {
      change.age += dt;
      change.show(Math.min(1, change.age / change.seconds));
      if (change.age < change.seconds) return true;
      change.end();
      return false;
    });
  }
  private run(seconds: number, show: Change["show"], end: () => void = () => {}, model?: THREE.Object3D) {
    this.changes.push({ seconds, show, end, model, age: 0 });
    show(0);
  }

  place(building: Building) {
    const { model, structure } = building;
    const squash = (tall: number, wide: number) => model.scale.set(wide, tall, wide).multiplyScalar(structure.scale);
    this.run(
      0.7,
      (k) => {
        const tall = k === 1 ? 1 : 1 - 0.85 * Math.exp(-7 * k) * Math.cos(15 * k);
        squash(tall, k === 1 ? 1 : 1 + (1 - tall) * 0.45);
      },
      undefined,
      model,
    );
    this.burst(building);
  }
  /** Something went in or out. */
  heave({ model, structure }: Building) {
    if (this.changes.some((change) => change.model === model)) return;
    this.run(
      0.5,
      (k) => {
        const up = Math.sin(k * 9.4) * (1 - k) * structure.heave;
        model.scale.set(1 + up * 0.6, 1 - up, 1 + up * 0.6).multiplyScalar(structure.scale);
      },
      undefined,
      model,
    );
  }
  remove(building: Building) {
    const { model, structure } = building;
    this.changes = this.changes.filter((change) => change.model !== model);
    this.run(
      0.3,
      (k) => model.scale.set(1 - k * k, (1 + 0.3 * k) * (1 - k ** 3), 1 - k * k).multiplyScalar(structure.scale),
      () => model.removeFromParent(),
      model,
    );
    this.burst(building);
  }
  /** A ring of dust around something that lands or goes. */
  private burst({ place, structure: { scale, lift } }: Building) {
    this.puff(place.position, place.turn, scale, lift * scale);
  }
  /** The same around any place. `high` is how far above it. */
  puff(at: THREE.Vector3, turn: THREE.Quaternion, scale: number, high = 0) {
    const map = (this.dab ??= brushDab(["#f3dcd2", "#cdb4c6", "#9d86a8", "#ffeedd"], 0.4));
    const group = new THREE.Group();
    group.quaternion.copy(turn);
    const ring = new THREE.Mesh(
      RING,
      new THREE.MeshBasicMaterial({ color: "#fff0d4", transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.position.y = high + 0.15;
    const puffs = Array.from(
      { length: PUFFS },
      (_, i) =>
        new THREE.Sprite(new THREE.SpriteMaterial({ map, rotation: i * 9, transparent: true, depthWrite: false })),
    );
    group.add(ring, ...puffs);
    this.scene.add(group);
    const size = scale * 0.9;
    this.run(
      1.1,
      (k) => {
        group.position.copy(at);
        const out = 1 - (1 - k) ** 3;
        ring.scale.setScalar(size * (0.5 + out * 1.6));
        ring.material.opacity = (1 - k) ** 2;
        puffs.forEach((puff, i) => {
          const a = (i / PUFFS) * TAU + i * 0.7;
          const r = size * (0.55 + out * (0.6 + (i % 3) * 0.2));
          puff.position.set(Math.cos(a) * r, high + 0.15 + out * (0.3 + (i % 4) * 0.28), Math.sin(a) * r);
          puff.scale.setScalar(size * (0.22 + out * 0.5));
          puff.material.opacity = (1 - k) * 0.85;
        });
      },
      () => group.removeFromParent(),
    );
  }
}
