// Everything that stands on the planets, and what happens when something is built or removed.
import * as THREE from "three";
import { setLevel } from "../assets";
import type { Dust } from "../effects";
import { Beacon } from "../machines/beacon";
import { Filter } from "../machines/filter";
import type { Machine, Source } from "../machines/machine";
import { Mixer } from "../machines/mixer";
import { Store } from "../machines/store";
import { vec } from "../math";
import { Pipes } from "../pipes/pipes";
import { pure } from "../resources";
import { playAt } from "../sound";
import type { Place, Planet, Spot } from "../world/planet";
import type { Building } from "./building";
import { BuildEffects } from "./effects";
import type { StructureModel } from "./models";
import type { Structure } from "./structures";

/** seconds between two lumps of a machine that digs something up */
const DIGGING = 2.4;
/** the top of the chimney of the extractor, in model units, and how thick its smoke is */
const CHIMNEY = vec(-0.19, 2.1, -0.19);
const CHIMNEY_SMOKE = 3.6;

/** Where a building is put: its place, and the way it faces there. */
export interface Seat {
  place: Place;
  spot?: Spot;
  position: THREE.Vector3;
  turn: THREE.Quaternion;
}

export class Buildings {
  readonly all: Building[] = [];
  readonly pipes: Pipes;
  private readonly effects: BuildEffects;
  private time = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly dust: Dust,
    private readonly models: Map<Structure, StructureModel>,
  ) {
    this.effects = new BuildEffects(scene);
    this.pipes = new Pipes(
      scene,
      dust,
      (building, stuff, input) => {
        const { machine, structure, place } = building;
        machine!.take(stuff, input);
        const isTank = structure.id === "mixer" || structure.id === "store";
        if (structure.id !== "mixer") this.effects.heave(building);
        playAt("gulp", place.position, isTank ? 0.4 : 1);
      },
      (building) => this.effects.heave(building),
    );
  }

  on(spot: Spot) {
    return this.all.find((building) => building.spot === spot);
  }
  has(structure: Structure, planet: Planet) {
    return this.all.some((building) => building.structure === structure && building.place.planet === planet);
  }
  ageOf(building: Building) {
    return this.time - building.builtAt;
  }

  add(structure: Structure, { place, spot, position, turn }: Seat) {
    const { model: original, solid } = this.models.get(structure)!;
    const model = original.clone();
    model.position.copy(position);
    model.quaternion.copy(turn);
    model.scale.setScalar(structure.scale);
    model.updateMatrixWorld(true);
    this.scene.add(model);

    const { planet, up } = place;
    const { scale } = structure;
    const solids = (structure.bodies ?? [{ x: 0, z: 0, ...solid }]).map(({ x, z, r, top }) => ({
      at: vec(x, 0, z).multiplyScalar(scale).applyQuaternion(turn).add(position).sub(planet.centre),
      up,
      scale,
      top,
      r,
    }));
    planet.solids.push(...solids);
    const building: Building = { structure, place, spot, model, solids, builtAt: this.time };
    building.machine = this.makeMachine(building);
    this.all.push(building);
    this.pipes.connect(building, sourceOf(building));
    if (structure.id === "extractor")
      spot?.smoke?.redirect(model.localToWorld(CHIMNEY.clone()).sub(planet.centre), CHIMNEY_SMOKE);
    this.effects.place(building);
    return building;
  }
  private makeMachine({ structure, model }: Building): Machine | undefined {
    switch (structure.id) {
      case "filter":
        return new Filter(model, this.dust);
      case "mixer":
        return new Mixer(model);
      case "store":
        return new Store(model);
      case "beacon":
        return new Beacon(model, this.scene);
    }
  }

  remove(building: Building) {
    this.all.splice(this.all.indexOf(building), 1);
    building.place.planet.removeSolids(building.solids);
    building.machine?.remove?.();
    building.spot?.smoke?.reset();
    this.pipes.disconnect(building);
    this.effects.remove(building);
  }

  /** Someone landed. */
  shake(at: THREE.Vector3, strength: number) {
    for (const { place, machine } of this.all) {
      const far = place.position.distanceTo(at);
      if (far < 12) machine?.shake?.((0.3 + strength) * (1 - far / 12));
    }
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    this.pipes.update(dt, eye);
    for (const { model, place, machine } of this.all) {
      const far = place.position.distanceTo(eye);
      setLevel(model, far < 45 ? 0 : far < 160 ? 1 : 2);
      machine?.update(dt, eye);
      for (const part of model.children) if (part.userData.spin) part.rotation.y += part.userData.spin * dt;
    }
    this.effects.update(dt);
  }
}

function sourceOf({ structure, machine }: Building): Source | undefined {
  if (machine instanceof Mixer) return machine;
  const { gives } = structure;
  return gives && { ready: true, every: DIGGING, draw: () => pure(gives) };
}
